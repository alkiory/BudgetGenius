import { BudgetService } from '@application/dashboard/services/budget.service';
import { OverviewService } from '@application/dashboard/services/overview.service';
import { TransactionService } from '@application/dashboard/services/transaction.service';

const CALLER = 7;
const SHARING_MEMBER = 8;
const PRIVATE_MEMBER = 9;

/** What a member with transactions on but budgets off resolves to. */
const settingsOf = () => ({
  getOrCreateSettings: jest.fn().mockResolvedValue({ timezone: 'UTC' }),
});

/**
 * The family a caller belongs to. `visibleUserIds` is kept because the shared
 * budget contribution flow still resolves permissions through it; the
 * dashboards use `groupMemberIds` and the per-row `isShared` flag instead.
 */
const familyOf = (members: number[] = [CALLER, SHARING_MEMBER]) => ({
  visibleUserIds: jest.fn(async (_userId: number, resource: string) =>
    resource === 'budgets' ? [CALLER] : [CALLER, SHARING_MEMBER],
  ),
  groupMemberIds: jest.fn(async () => members),
  ratesFor: jest.fn().mockResolvedValue(new Map([[CALLER, 1]])),
});

function queryBuilder(result: unknown = {}) {
  const builder = {
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    leftJoin: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getRawOne: jest.fn().mockResolvedValue(result),
    getRawMany: jest.fn().mockResolvedValue([]),
  };
  return builder;
}

const overviewService = (family: unknown, builder = queryBuilder(), repo = {}) =>
  new OverviewService(
    {
      getRepository: jest.fn(() => ({
        createQueryBuilder: jest.fn(() => builder),
      })),
    } as never,
    {
      getExpensesByCategory: jest.fn().mockResolvedValue([]),
      getAggregate: jest.fn().mockResolvedValue({ income: 0, expense: 0, net: 0 }),
      ...repo,
    } as never,
    { findAndCount: jest.fn().mockResolvedValue({ transactions: [], meta: {} }) } as never,
    family as never,
    settingsOf() as never,
  );

describe('the personal dashboard never mixes the family ledger', () => {
  it('sums only the caller in the overview', async () => {
    const builder = queryBuilder({ income: '100', expenses: '-40' });
    const service = overviewService(familyOf(), builder);

    await service.getOverview(CALLER);

    const [, params] = builder.where.mock.calls[0];
    expect(params.userIds).toEqual([CALLER]);
    // Neither a sharing nor a private relative reaches the SQL.
    expect(params.userIds).not.toContain(SHARING_MEMBER);
    expect(params.userIds).not.toContain(PRIVATE_MEMBER);
  });

  it('keeps the expense breakdown on the caller', async () => {
    const repo = { getExpensesByCategory: jest.fn().mockResolvedValue([]) };
    const service = overviewService(familyOf(), queryBuilder(), repo);

    await service.getExpenseBreakdown(CALLER);

    expect(repo.getExpensesByCategory).toHaveBeenCalledWith(
      [CALLER],
      expect.any(String),
      expect.any(String),
    );
  });

  it('lists the recent slice from the caller only', async () => {
    const repo = {
      getAggregate: jest.fn().mockResolvedValue({ income: 0, expense: 0, net: 0 }),
    };
    const service = overviewService(familyOf(), queryBuilder(), repo);
    const txRepo = (service as unknown as { txRepo: { findAndCount: jest.Mock } })
      .txRepo;

    await service.getRecentSummary(CALLER, 20);

    expect(repo.getAggregate).toHaveBeenCalledWith(
      [CALLER],
      expect.any(String),
      expect.any(String),
      false,
    );
    expect(txRepo.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({ userIds: [CALLER], sharedOnly: false }),
    );
  });
});

describe('the family panel reads the published rows', () => {
  it('covers every member and keeps only what they shared', async () => {
    const builder = queryBuilder({ income: '100', expenses: '-40' });
    const service = overviewService(
      familyOf([CALLER, SHARING_MEMBER, PRIVATE_MEMBER]),
      builder,
    );

    await service.getOverview(CALLER, {}, 'group');

    const [, params] = builder.where.mock.calls[0];
    expect(params.userIds).toEqual([CALLER, SHARING_MEMBER, PRIVATE_MEMBER]);
    // The per-row flag is what narrows the panel, so a private movement of a
    // member who is in the family still never shows up.
    expect(
      builder.andWhere.mock.calls.some(
        ([clause]) => clause === 't."isShared" = true',
      ),
    ).toBe(true);
  });

  it('asks the transaction list for the shared rows only', async () => {
    const txRepo = {
      findAndCount: jest.fn().mockResolvedValue({ transactions: [], meta: {} }),
    };
    const service = new TransactionService(
      txRepo as never,
      { findById: jest.fn().mockResolvedValue({ id: CALLER }) } as never,
      familyOf([CALLER, SHARING_MEMBER, PRIVATE_MEMBER]) as never,
    );

    await service.getTransactionsByUser({
      userId: CALLER,
      offset: 0,
      limit: 50,
      scope: 'group',
    });

    expect(txRepo.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({
        userIds: [CALLER, SHARING_MEMBER, PRIVATE_MEMBER],
        sharedOnly: true,
      }),
    );
  });

  it('exports the same shared rows the panel lists', async () => {
    const txRepo = { findForExport: jest.fn().mockResolvedValue([]) };
    const service = new TransactionService(
      txRepo as never,
      { findById: jest.fn().mockResolvedValue({ id: CALLER }) } as never,
      familyOf([CALLER, SHARING_MEMBER]) as never,
    );

    await service.getTransactionsForExport(CALLER, {}, 'group');

    expect(txRepo.findForExport).toHaveBeenCalledWith({
      userIds: [CALLER, SHARING_MEMBER],
      filters: {},
      sharedOnly: true,
    });
  });

  it('keeps a personal export on the caller alone', async () => {
    const txRepo = { findForExport: jest.fn().mockResolvedValue([]) };
    const service = new TransactionService(
      txRepo as never,
      { findById: jest.fn().mockResolvedValue({ id: CALLER }) } as never,
      familyOf([CALLER, SHARING_MEMBER]) as never,
    );

    await service.getTransactionsForExport(CALLER, {});

    expect(txRepo.findForExport).toHaveBeenCalledWith({
      userIds: [CALLER],
      filters: {},
      sharedOnly: false,
    });
  });

  it('lists the family budgets and feeds their progress from the members', async () => {
    const repo = {
      findByUsers: jest
        .fn()
        .mockResolvedValue([
          { id: 1, name: 'Casa', type: 'spending', categories: [] },
        ]),
      sumExpenseAmountsByBudget: jest.fn().mockResolvedValue([]),
      sumLinkedSavingsByCategory: jest.fn().mockResolvedValue([]),
    };
    const service = new BudgetService(
      repo as never,
      repo as never,
      { findById: jest.fn().mockResolvedValue({ id: CALLER }) } as never,
      { log: jest.fn(), warn: jest.fn(), error: jest.fn() } as never,
      {} as never,
      familyOf([CALLER, SHARING_MEMBER]) as never,
    );

    await service.getBudgets(CALLER, 'group');

    expect(repo.findByUsers).toHaveBeenCalledWith(
      [CALLER, SHARING_MEMBER],
      true,
    );
  });
});

describe('the family switches seed new items', () => {
  const transactionService = (sharedByDefault: boolean) => {
    const txRepo = {
      findByUser: jest.fn().mockResolvedValue({ id: CALLER }),
      findBestBudgetCategoryId: jest.fn().mockResolvedValue(null),
      create: jest.fn(async (row: unknown) => row),
    };
    const service = new TransactionService(
      txRepo as never,
      {} as never,
      {
        ...familyOf(),
        sharesNewItemsByDefault: jest.fn().mockResolvedValue(sharedByDefault),
      } as never,
    );
    return { service, txRepo };
  };

  it('publishes a new movement when the switch is on and the form is silent', async () => {
    const { service, txRepo } = transactionService(true);

    await service.createTransaction(CALLER, {
      date: '2026-12-10',
      description: 'Rent',
      category: 'Housing',
      amount: -10,
    } as never);

    expect(txRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ isShared: true }),
    );
  });

  it('an explicit answer from the form wins over the switch', async () => {
    const { service, txRepo } = transactionService(true);

    await service.createTransaction(CALLER, {
      date: '2026-12-10',
      description: 'Rent',
      category: 'Housing',
      amount: -10,
      isShared: false,
    } as never);

    expect(txRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ isShared: false }),
    );
  });
});

describe('lists respect the personal scope by default', () => {
  it('the transaction list asks for the caller only', async () => {
    const txRepo = {
      findAndCount: jest.fn().mockResolvedValue({ transactions: [], meta: {} }),
    };
    const service = new TransactionService(
      txRepo as never,
      { findById: jest.fn().mockResolvedValue({ id: CALLER }) } as never,
      familyOf() as never,
    );

    await service.getTransactionsByUser({ userId: CALLER, offset: 0, limit: 50 });

    expect(txRepo.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({ userIds: [CALLER], sharedOnly: false }),
    );
  });

  it('the budget list lists only the caller’s budgets', async () => {
    const repo = {
      findByUsers: jest
        .fn()
        .mockResolvedValue([
          { id: 1, name: 'Casa', type: 'spending', categories: [] },
        ]),
      sumExpenseAmountsByBudget: jest.fn().mockResolvedValue([]),
      sumLinkedSavingsByCategory: jest.fn().mockResolvedValue([]),
    };
    const service = new BudgetService(
      repo as never,
      repo as never,
      { findById: jest.fn().mockResolvedValue({ id: CALLER }) } as never,
      { log: jest.fn(), warn: jest.fn(), error: jest.fn() } as never,
      {} as never,
      familyOf() as never,
    );

    await service.getBudgets(CALLER);

    expect(repo.findByUsers).toHaveBeenCalledWith([CALLER], false);
    expect(repo.sumExpenseAmountsByBudget).toHaveBeenCalledWith([CALLER]);
    expect(repo.sumLinkedSavingsByCategory).toHaveBeenCalledWith([CALLER]);
  });
});
