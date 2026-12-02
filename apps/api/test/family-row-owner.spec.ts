import { BudgetRepository } from '@adapters/dashboard/persistence/budget.repository';
import { TransactionRepository } from '@adapters/dashboard/persistence/transaction.repository';
import { BudgetService } from '@application/dashboard/services/budget.service';

const CALLER = 7;
const RELATIVE = 8;

/** The service needs the caller to exist before it reads anything. */
const userRepo = {
  findById: jest.fn().mockResolvedValue({ id: CALLER, budgets: [] }),
};

const logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };

/** Only these accounts are visible; the family logic is covered elsewhere. */
const family = { visibleUserIds: jest.fn(async (id: number) => [id, RELATIVE]) };

describe('family lists say whose row each line is', () => {
  it('the transaction list labels every row with its owner and never loads the credentials', async () => {
    const repo = {
      findAndCount: jest.fn().mockResolvedValue([
        [
          {
            id: 1,
            amount: -12,
            user: { id: RELATIVE, name: 'Ana', surname: 'Ruiz' },
          },
          {
            id: 2,
            amount: 30,
            user: { id: CALLER, name: 'Luis', surname: 'Paz' },
          },
        ],
        2,
      ]),
    };
    const repository = new TransactionRepository(repo as never, {} as never);

    const result = await repository.findAndCount({
      userId: CALLER,
      userIds: [CALLER, RELATIVE],
      offset: 0,
      limit: 50,
    });

    expect(result.transactions).toEqual([
      expect.objectContaining({
        id: 1,
        owner: { userId: RELATIVE, name: 'Ana Ruiz' },
      }),
      expect.objectContaining({
        id: 2,
        owner: { userId: CALLER, name: 'Luis Paz' },
      }),
    ]);

    const [options] = repo.findAndCount.mock.calls[0];
    expect(options.relations).toEqual({ user: true });
    expect(options.select.user).toEqual({
      id: true,
      name: true,
      surname: true,
    });
    // The label is built from the name only; a whole-user select would put
    // the password hash in every list response.
    expect(JSON.stringify(options.select)).not.toContain('password');
    expect(JSON.stringify(options.select)).not.toContain('refreshToken');
  });

  it('the budget list loads the owner relation but no credentials', async () => {
    const repo = { find: jest.fn().mockResolvedValue([]) };
    const repository = new BudgetRepository(
      repo as never,
      {} as never,
      {} as never,
    );

    await repository.findByUsers([CALLER, RELATIVE]);

    const [options] = repo.find.mock.calls[0];
    expect(options.relations).toEqual({ categories: true, user: true });
    expect(options.select.user).toEqual({
      id: true,
      name: true,
      surname: true,
    });
    expect(JSON.stringify(options.select)).not.toContain('password');
    expect(JSON.stringify(options.select)).not.toContain('refreshToken');
  });

  it('the budget list response exposes the owner and drops the raw user', async () => {
    const repo = {
      findByUsers: jest.fn().mockResolvedValue([
        {
          id: 3,
          name: 'Casa',
          type: 'spending',
          totalAllocated: 0,
          totalSpent: 0,
          categories: [],
          user: { id: RELATIVE, name: 'Ana', surname: 'Ruiz' },
        },
      ]),
      sumExpenseAmountsByBudget: jest.fn().mockResolvedValue([]),
      sumLinkedSavingsByCategory: jest.fn().mockResolvedValue([]),
    };
    const service = new BudgetService(
      repo as never,
      repo as never,
      userRepo as never,
      logger as never,
      {} as never,
      family as never,
    );

    const [budget] = await service.getBudgets(CALLER);

    expect(budget.owner).toEqual({ userId: RELATIVE, name: 'Ana Ruiz' });
    expect(budget).not.toHaveProperty('user');
  });
});
