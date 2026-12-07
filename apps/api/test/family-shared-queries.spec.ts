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

const scopeOf = (overrides: Record<string, number[]> = {}) => ({
  visibleUserIds: jest.fn(async (_userId: number, resource: string) =>
    overrides[resource] ?? [CALLER, SHARING_MEMBER],
  ),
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

describe('dashboard respects the sharing flags', () => {
  it('sums only visible accounts in the overview', async () => {
    const builder = queryBuilder({ income: '100', expenses: '-40' });
    const dataSource = {
      getRepository: jest.fn(() => ({
        createQueryBuilder: jest.fn(() => builder),
      })),
    };
    const service = new OverviewService(
      dataSource as never,
      { getExpensesByCategory: jest.fn() } as never,
      { findAndCount: jest.fn() } as never,
      scopeOf() as never,
      settingsOf() as never,
    );

    await service.getOverview(CALLER);

    const [, params] = builder.where.mock.calls[0];
    expect(params.userIds).toEqual([CALLER, SHARING_MEMBER]);
    // The private member never reaches the SQL.
    expect(params.userIds).not.toContain(PRIVATE_MEMBER);
  });

  it('keeps the expense breakdown on the same accounts', async () => {
    const repo = {
      getExpensesByCategory: jest.fn().mockResolvedValue([]),
      getAggregate: jest.fn(),
    };
    const service = new OverviewService(
      { getRepository: jest.fn() } as never,
      repo as never,
      { findAndCount: jest.fn() } as never,
      scopeOf() as never,
      settingsOf() as never,
    );

    await service.getExpenseBreakdown(CALLER);

    expect(repo.getExpensesByCategory).toHaveBeenCalledWith(
      [CALLER, SHARING_MEMBER],
      expect.any(String),
      expect.any(String),
    );
  });

  it('lists the recent slice from the visible accounts only', async () => {
    const repo = {
      getExpensesByCategory: jest.fn(),
      getAggregate: jest.fn().mockResolvedValue({ income: 0, expense: 0, net: 0 }),
    };
    const txRepo = {
      findAndCount: jest.fn().mockResolvedValue({ transactions: [], meta: {} }),
    };
    const service = new OverviewService(
      { getRepository: jest.fn() } as never,
      repo as never,
      txRepo as never,
      scopeOf() as never,
      settingsOf() as never,
    );

    await service.getRecentSummary(CALLER, 20);

    expect(repo.getAggregate).toHaveBeenCalledWith(
      [CALLER, SHARING_MEMBER],
      expect.any(String),
      expect.any(String),
    );
    expect(txRepo.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({
        userIds: [CALLER, SHARING_MEMBER],
      }),
    );
  });
});

describe('lists respect the sharing flags', () => {
  it('the transaction list asks for the visible accounts', async () => {
    const txRepo = {
      findAndCount: jest.fn().mockResolvedValue({ transactions: [], meta: {} }),
    };
    const service = new TransactionService(
      txRepo as never,
      { findById: jest.fn().mockResolvedValue({ id: CALLER }) } as never,
      scopeOf() as never,
    );

    await service.getTransactionsByUser({ userId: CALLER, offset: 0, limit: 50 });

    expect(txRepo.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({ userIds: [CALLER, SHARING_MEMBER] }),
    );
    expect(txRepo.findAndCount.mock.calls[0][0].userIds).not.toContain(PRIVATE_MEMBER);
  });

  it('the budget list uses budgets visibility for rows and transactions visibility for progress', async () => {
    const repo = {
      findByUsers: jest
        .fn()
        .mockResolvedValue([
          { id: 1, name: 'Casa', type: 'spending', categories: [] },
        ]),
      sumExpenseAmountsByBudget: jest.fn().mockResolvedValue([]),
      sumLinkedSavingsByCategory: jest.fn().mockResolvedValue([]),
    };
    const family = {
      visibleUserIds: jest.fn(async (_userId: number, resource: string) =>
        resource === 'budgets' ? [CALLER] : [CALLER, SHARING_MEMBER],
      ),
    };
    const service = new BudgetService(
      repo as never,
      repo as never,
      { findById: jest.fn().mockResolvedValue({ id: CALLER }) } as never,
      { log: jest.fn(), warn: jest.fn(), error: jest.fn() } as never,
      {} as never,
      family as never,
    );

    await service.getBudgets(CALLER);

    // Nobody else published budgets, so only the caller's rows are listed...
    expect(repo.findByUsers).toHaveBeenCalledWith([CALLER]);
    expect(repo.findByUsers.mock.calls[0][0]).not.toContain(PRIVATE_MEMBER);
    // ...while the progress behind them follows the transaction flag.
    expect(repo.sumExpenseAmountsByBudget).toHaveBeenCalledWith([CALLER, SHARING_MEMBER]);
    expect(repo.sumLinkedSavingsByCategory).toHaveBeenCalledWith([CALLER, SHARING_MEMBER]);
  });
});
