import { OverviewService } from '@application/dashboard/services/overview.service';

const queryBuilder = () => {
  const builder: any = {
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    leftJoin: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    groupBy: jest.fn().mockReturnThis(),
    getRawOne: jest.fn().mockResolvedValue({ income: '100', expenses: '-40' }),
    getRawMany: jest.fn().mockResolvedValue([]),
  };
  return builder;
};

describe('OverviewService period filter', () => {
  it('passes the inclusive range to the SQL aggregate and returns its start', async () => {
    const builder = queryBuilder();
    const service = new OverviewService(
      {
        getRepository: jest.fn(() => ({
          createQueryBuilder: jest.fn(() => builder),
        })),
      } as never,
      { getExpensesByCategory: jest.fn() } as never,
      { findAndCount: jest.fn() } as never,
      {
        visibleUserIds: jest.fn().mockResolvedValue([7]),
        ratesFor: jest.fn().mockResolvedValue(new Map([[7, 1]])),
      } as never,
      {
        getOrCreateSettings: jest
          .fn()
          .mockResolvedValue({ timezone: 'America/Bogota' }),
      } as never,
    );

    const result = await service.getOverview(7, {
      start: '2026-01-01',
      end: '2026-01-31',
    });

    expect(builder.andWhere).toHaveBeenCalledWith(
      't.date >= :start AND t.date <= :end',
      { start: '2026-01-01', end: '2026-01-31' },
    );
    expect(result.period).toBe('2026-01-01');
    expect(result.income).toBe(100);
    expect(result.expenses).toBe(40);
  });

  it('passes the same range to the category breakdown', async () => {
    const repo = {
      getExpensesByCategory: jest.fn().mockResolvedValue([]),
    };
    const service = new OverviewService(
      { getRepository: jest.fn() } as never,
      repo as never,
      { findAndCount: jest.fn() } as never,
      {
        visibleUserIds: jest.fn().mockResolvedValue([7]),
        ratesFor: jest.fn().mockResolvedValue(new Map([[7, 1]])),
      } as never,
      {
        getOrCreateSettings: jest
          .fn()
          .mockResolvedValue({ timezone: 'America/Bogota' }),
      } as never,
    );

    const result = await service.getExpenseBreakdown(7, {
      start: '2026-02-01',
      end: '2026-02-28',
    });

    expect(result.period).toBe('2026-02-01');
    expect(repo.getExpensesByCategory).toHaveBeenCalledWith(
      [7],
      '2026-02-01',
      '2026-02-28',
    );
  });
});
