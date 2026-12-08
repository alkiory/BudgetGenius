import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { TransactionService } from '@application/dashboard/services/transaction.service';

/**
 * D2.2 — the attribution decided at write time is the contract these tests
 * pin down: incomes never link, ambiguity stays NULL, explicit ids must be
 * owned, and edits re-resolve instead of keeping a stale link.
 */
const makeTransactionRepo = () => ({
  findByUser: jest.fn().mockResolvedValue({ id: 1, transactions: [] }),
  create: jest
    .fn()
    .mockImplementation(async (transaction) => ({ id: 99, ...transaction })),
  createMany: jest.fn().mockResolvedValue(undefined),
  linkBudgetCategories: jest.fn().mockResolvedValue(0),
  findImportReceipt: jest.fn().mockResolvedValue(null),
  insertImportWithReceipt: jest.fn().mockResolvedValue(0),
  reconcileImport: jest.fn().mockResolvedValue(0),
  insertCategories: jest.fn().mockResolvedValue(undefined),
  findBestBudgetCategoryId: jest.fn().mockResolvedValue(null),
  findOwnedBudgetCategoryId: jest.fn().mockResolvedValue(null),
  // The update path reads the current row to keep a savings deposit linked;
  // these fixtures are plain expenses, so the link starts empty.
  findOne: jest.fn().mockResolvedValue({
    id: 3,
    category: 'Restaurantes',
    amount: -10,
    budgetCategoryId: null,
  }),
  findOwnedSavingsCategoryId: jest.fn().mockResolvedValue(null),
  update: jest.fn().mockImplementation(async (transaction) => transaction),
});

const makeUserRepo = () => ({
  findById: jest.fn().mockResolvedValue({ id: 1 }),
});

const expenseDto = {
  date: '2026-11-10T00:00:00.000Z',
  description: 'Cena',
  category: 'Restaurantes',
  amount: -25.5,
};

describe('TransactionService — D2.2 attribution', () => {
  let transactionRepo: ReturnType<typeof makeTransactionRepo>;
  let service: TransactionService;

  beforeEach(() => {
    transactionRepo = makeTransactionRepo();
    service = new TransactionService(
      transactionRepo as never,
      makeUserRepo() as never,
      { visibleUserIds: jest.fn(async (id: number) => [id]) } as never,
    );
  });

  it('links an expense to the best spending category', async () => {
    transactionRepo.findBestBudgetCategoryId.mockResolvedValue(5);

    await service.createTransaction(1, expenseDto as never);

    expect(transactionRepo.findBestBudgetCategoryId).toHaveBeenCalledWith({
      userId: 1,
      day: '2026-11-10',
      category: 'Restaurantes',
    });
    expect(transactionRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ budgetCategoryId: 5, amount: -25.5 }),
    );
  });

  it('leaves an expense unlinked when no spending category matches', async () => {
    transactionRepo.findBestBudgetCategoryId.mockResolvedValue(null);

    await service.createTransaction(1, expenseDto as never);

    expect(transactionRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ budgetCategoryId: null }),
    );
  });

  it('never links income, even if the client sends a category id', async () => {
    await service.createTransaction(1, {
      ...expenseDto,
      amount: 1500,
      budgetCategoryId: 5,
    } as never);

    expect(transactionRepo.findOwnedBudgetCategoryId).not.toHaveBeenCalled();
    expect(transactionRepo.findBestBudgetCategoryId).not.toHaveBeenCalled();
    expect(transactionRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ budgetCategoryId: null, amount: 1500 }),
    );
  });

  it('accepts an explicit category owned by the caller without guessing', async () => {
    transactionRepo.findOwnedBudgetCategoryId.mockResolvedValue(7);

    await service.createTransaction(1, {
      ...expenseDto,
      budgetCategoryId: 7,
    } as never);

    expect(transactionRepo.findOwnedBudgetCategoryId).toHaveBeenCalledWith(
      7,
      1,
    );
    expect(transactionRepo.findBestBudgetCategoryId).not.toHaveBeenCalled();
    expect(transactionRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ budgetCategoryId: 7 }),
    );
  });

  it('rejects an explicit category that belongs to another user', async () => {
    transactionRepo.findOwnedBudgetCategoryId.mockResolvedValue(null);

    await expect(
      service.createTransaction(1, {
        ...expenseDto,
        budgetCategoryId: 7,
      } as never),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(transactionRepo.create).not.toHaveBeenCalled();
  });

  it('re-resolves the link when an expense is edited', async () => {
    transactionRepo.findBestBudgetCategoryId.mockResolvedValue(4);

    await service.updateTransaction(1, {
      id: 3,
      ...expenseDto,
      amount: -10,
    } as never);

    expect(transactionRepo.findBestBudgetCategoryId).toHaveBeenCalledWith({
      userId: 1,
      day: '2026-11-10',
      category: 'Restaurantes',
    });
    expect(transactionRepo.update).toHaveBeenCalledWith(
      expect.objectContaining({ id: 3, budgetCategoryId: 4 }),
      1,
    );
  });

  it('clears the link when an expense becomes income', async () => {
    await service.updateTransaction(1, {
      id: 3,
      ...expenseDto,
      amount: 99,
    } as never);

    expect(transactionRepo.findBestBudgetCategoryId).not.toHaveBeenCalled();
    expect(transactionRepo.update).toHaveBeenCalledWith(
      expect.objectContaining({ budgetCategoryId: null }),
      1,
    );
  });

  it('links imported rows with one set-based pass', async () => {
    const result = await service.importTransactions(1, [
      {
        date: '2026-11-10',
        description: 'Cena',
        category: 'Restaurantes',
        amount: -12,
      },
    ] as never);

    expect(transactionRepo.createMany).toHaveBeenCalledTimes(1);
    expect(transactionRepo.linkBudgetCategories).toHaveBeenCalledWith(1);
    expect(result).toEqual({
      created: 1,
      skippedDuplicates: 0,
      replayed: false,
    });
  });

  it('replays the stored outcome for the same key and payload', async () => {
    const items = [
      {
        date: '2026-11-10',
        description: 'Cena',
        category: 'Restaurantes',
        amount: -12,
      },
    ] as never;

    transactionRepo.insertImportWithReceipt.mockResolvedValue(1);
    await service.importTransactions(1, items, 'import-key-1234');
    const { payloadHash } =
      transactionRepo.insertImportWithReceipt.mock.calls[0][0];

    transactionRepo.findImportReceipt.mockResolvedValue({
      id: 7,
      payloadHash,
      fingerprintVersion: 2,
      createdCount: 1,
    });
    const replay = await service.importTransactions(
      1,
      items,
      'import-key-1234',
    );

    expect(replay).toEqual({
      created: 0,
      createdCount: 1,
      skippedDuplicates: 0,
      replayed: true,
    });
    expect(transactionRepo.reconcileImport).toHaveBeenCalledWith({
      userId: 1,
      receiptId: 7,
      items: [expect.objectContaining({ description: 'Cena' })],
    });
    expect(transactionRepo.insertImportWithReceipt).toHaveBeenCalledTimes(1);
    // Nothing was missing, so the retry inserts nothing and does not relink.
    expect(transactionRepo.linkBudgetCategories).toHaveBeenCalledTimes(1);
  });

  it('puts the deleted rows of a replayed import back', async () => {
    const items = [
      {
        date: '2026-11-10',
        description: 'Cena',
        category: 'Restaurantes',
        amount: -12,
      },
    ] as never;

    transactionRepo.insertImportWithReceipt.mockResolvedValue(1);
    await service.importTransactions(1, items, 'import-key-1234');
    const { payloadHash } =
      transactionRepo.insertImportWithReceipt.mock.calls[0][0];

    transactionRepo.findImportReceipt.mockResolvedValue({
      id: 7,
      payloadHash,
      fingerprintVersion: 2,
      createdCount: 1,
    });
    transactionRepo.reconcileImport.mockResolvedValue(1);

    const replay = await service.importTransactions(
      1,
      items,
      'import-key-1234',
    );

    expect(replay).toEqual({
      created: 1,
      createdCount: 1,
      skippedDuplicates: 0,
      replayed: true,
    });
    // Restored rows deserve the same budget attribution as a fresh import.
    expect(transactionRepo.linkBudgetCategories).toHaveBeenCalledTimes(2);
  });

  it('writes the workbook categories inside the receipt transaction', async () => {
    await service.importTransactions(
      1,
      [
        {
          date: '2026-11-10',
          description: 'Cena',
          category: 'Restaurantes',
          amount: -12,
        },
      ] as never,
      'import-key-1234',
      [{ name: 'Restaurantes', value: 0 }],
    );

    // Categories travel with the rows so both are validated and written
    // together, instead of a second request that can fail on its own.
    expect(transactionRepo.insertImportWithReceipt).toHaveBeenCalledWith(
      expect.objectContaining({
        categories: [{ name: 'Restaurantes', value: 0 }],
      }),
    );
  });

  it('does not recreate categories when the import is replayed', async () => {
    const items = [
      {
        date: '2026-11-10',
        description: 'Cena',
        category: 'Restaurantes',
        amount: -12,
      },
    ] as never;

    const categories = [{ name: 'Restaurantes', value: 0 }];
    transactionRepo.insertImportWithReceipt.mockResolvedValue(1);
    await service.importTransactions(1, items, 'import-key-1234', categories);
    const { payloadHash } =
      transactionRepo.insertImportWithReceipt.mock.calls[0][0];

    transactionRepo.findImportReceipt.mockResolvedValue({
      id: 7,
      payloadHash,
      fingerprintVersion: 2,
      createdCount: 1,
    });
    transactionRepo.insertImportWithReceipt.mockClear();
    transactionRepo.insertCategories.mockClear();

    await service.importTransactions(1, items, 'import-key-1234', categories);

    // A category the user deleted since the import must stay deleted.
    expect(transactionRepo.insertCategories).not.toHaveBeenCalled();
    expect(transactionRepo.insertImportWithReceipt).not.toHaveBeenCalled();
  });

  it('replays when the same categories come back with the same rows', async () => {
    const items = [
      {
        date: '2026-11-10',
        description: 'Cena',
        category: 'Restaurantes',
        amount: -12,
      },
    ] as never;
    const categories = [{ name: 'Restaurantes', value: 750 }];

    transactionRepo.insertImportWithReceipt.mockResolvedValue(1);
    await service.importTransactions(1, items, 'import-key-1234', categories);
    const { payloadHash } =
      transactionRepo.insertImportWithReceipt.mock.calls[0][0];

    transactionRepo.findImportReceipt.mockResolvedValue({
      id: 7,
      payloadHash,
      fingerprintVersion: 2,
      createdCount: 1,
    });

    const replay = await service.importTransactions(
      1,
      items,
      'import-key-1234',
      categories,
    );

    expect(replay).toMatchObject({ replayed: true, created: 0 });
  });

  it('rejects a reused key whose category values changed', async () => {
    const items = [
      {
        date: '2026-11-10',
        description: 'Alquiler',
        category: 'Housing',
        amount: -750,
      },
    ] as never;

    transactionRepo.insertImportWithReceipt.mockResolvedValue(1);
    await service.importTransactions(1, items, 'import-key-1234', [
      { name: 'Housing', value: 750 },
    ]);
    const { payloadHash } =
      transactionRepo.insertImportWithReceipt.mock.calls[0][0];

    transactionRepo.findImportReceipt.mockResolvedValue({
      id: 7,
      payloadHash,
      fingerprintVersion: 2,
      createdCount: 1,
    });

    // The categories are part of what the import writes, so a changed batch is
    // a different payload — not a replay that silently keeps the old value.
    await expect(
      service.importTransactions(1, items, 'import-key-1234', [
        { name: 'Housing', value: 800 },
      ]),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects a reused key with a different payload', async () => {
    transactionRepo.findImportReceipt.mockResolvedValue({
      payloadHash: 'a'.repeat(64),
      createdCount: 1,
    });

    await expect(
      service.importTransactions(
        1,
        [
          {
            date: '2026-11-11',
            description: 'Otra cena',
            category: 'Restaurantes',
            amount: -20,
          },
        ] as never,
        'import-key-1234',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('drops exact duplicate lines within one payload', async () => {
    const item = {
      date: '2026-11-10',
      description: 'Cena',
      category: 'Restaurantes',
      amount: -12,
    };

    const result = await service.importTransactions(1, [
      item,
      { ...item },
    ] as never);

    expect(transactionRepo.createMany).toHaveBeenCalledWith(
      [expect.objectContaining({ description: 'Cena' })],
      1,
    );
    expect(result).toEqual({
      created: 1,
      skippedDuplicates: 1,
      replayed: false,
    });
  });

  it('rejects an invalid idempotency key', async () => {
    await expect(
      service.importTransactions(1, [] as never, 'short'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transactionRepo.createMany).not.toHaveBeenCalled();
  });

  describe('savings deposit reclassification', () => {
    it('clears isSavingsDeposit when a deposit is reclassified as income', async () => {
      transactionRepo.findOne.mockResolvedValue({
        id: 10,
        category: 'Savings',
        amount: -100,
        budgetCategoryId: 42,
        isSavingsDeposit: true,
      } as never);

      await service.updateTransaction(1, {
        id: 10,
        date: '2026-11-10T00:00:00.000Z',
        description: 'Refund',
        category: 'Savings',
        amount: 100,
      } as never);

      expect(transactionRepo.update).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 10,
          budgetCategoryId: null,
          isSavingsDeposit: false,
        }),
        1,
      );
    });

    it('clears isSavingsDeposit when a deposit is reclassified as ordinary spending', async () => {
      transactionRepo.findOne.mockResolvedValue({
        id: 11,
        category: 'Savings',
        amount: -100,
        budgetCategoryId: 42,
        isSavingsDeposit: true,
      } as never);
      transactionRepo.findBestBudgetCategoryId.mockResolvedValue(9);

      await service.updateTransaction(1, {
        id: 11,
        date: '2026-11-10T00:00:00.000Z',
        description: 'Groceries',
        category: 'Food',
        amount: -100,
      } as never);

      expect(transactionRepo.update).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 11,
          budgetCategoryId: 9,
          isSavingsDeposit: false,
        }),
        1,
      );
    });

    it('preserves isSavingsDeposit on edits that keep the savings classification', async () => {
      transactionRepo.findOne.mockResolvedValue({
        id: 12,
        category: 'Savings',
        amount: -100,
        budgetCategoryId: 42,
        isSavingsDeposit: true,
      } as never);
      transactionRepo.findOwnedSavingsCategoryId.mockResolvedValue(42);

      await service.updateTransaction(1, {
        id: 12,
        date: '2026-11-10T00:00:00.000Z',
        description: 'Updated deposit note',
        category: 'Savings',
        amount: -150,
      } as never);

      expect(transactionRepo.update).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 12,
          budgetCategoryId: 42,
          isSavingsDeposit: true,
        }),
        1,
      );
    });

    it('preserves isSavingsDeposit when editing a deposit whose goal was deleted', async () => {
      transactionRepo.findOne.mockResolvedValue({
        id: 13,
        category: 'Savings',
        amount: -100,
        budgetCategoryId: null,
        isSavingsDeposit: true,
      } as never);
      transactionRepo.findBestBudgetCategoryId.mockResolvedValue(null);

      await service.updateTransaction(1, {
        id: 13,
        date: '2026-11-10T00:00:00.000Z',
        description: 'Edited orphan deposit',
        category: 'Savings',
        amount: -120,
      } as never);

      expect(transactionRepo.update).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 13,
          budgetCategoryId: null,
          isSavingsDeposit: true,
        }),
        1,
      );
    });
  });
});
