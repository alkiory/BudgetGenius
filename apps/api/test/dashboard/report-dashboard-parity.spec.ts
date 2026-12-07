import { OverviewService } from '@application/dashboard/services/overview.service';
import { ReportService } from '@application/dashboard/services/reports.service';

/**
 * Regression for the two screens that used to disagree for a family: the
 * dashboard included shared rows and converted currencies, while Informes
 * filtered only the caller. Both now consume the same owner buckets.
 */
describe('dashboard and reports parity', () => {
  const caller = 7;
  const relative = 8;

  it('produce the same family total for the same December period', async () => {
    const builder: any = {
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      getRawMany: jest
        .fn()
        .mockResolvedValueOnce([
          { userId: String(caller), income: '100' },
          { userId: String(relative), income: '50' },
        ])
        .mockResolvedValueOnce([
          { userId: String(caller), expenses: '-20' },
          { userId: String(relative), expenses: '-10' },
        ]),
    };
    const family = {
      visibleUserIds: jest.fn().mockResolvedValue([caller, relative]),
      ratesFor: jest.fn().mockResolvedValue(
        new Map([
          [caller, 1],
          [relative, 2],
        ]),
      ),
    };

    const dashboard = new OverviewService(
      {
        getRepository: jest.fn(() => ({
          createQueryBuilder: jest.fn(() => builder),
        })),
      } as never,
      { getExpensesByCategory: jest.fn() } as never,
      { findAndCount: jest.fn() } as never,
      family as never,
      {
        getOrCreateSettings: jest
          .fn()
          .mockResolvedValue({ timezone: 'Europe/Madrid' }),
      } as never,
    );

    const reports = new ReportService(
      {
        getMonthlyOverviewForRange: jest.fn(async (_start, _end, ownerId) =>
          ownerId === caller
            ? [
                {
                  month: 'Dec 2026',
                  monthKey: '2026-12',
                  income: 100,
                  expenses: 20,
                },
              ]
            : [
                {
                  month: 'Dec 2026',
                  monthKey: '2026-12',
                  income: 50,
                  expenses: 10,
                },
              ],
        ),
      } as never,
      family as never,
    );

    const dashboardResult = await dashboard.getOverview(caller, {
      start: '2026-12-01',
      end: '2026-12-31',
    });
    const reportRows = await reports.getOverviewForRange({
      start: new Date('2026-12-01'),
      end: new Date('2027-01-01'),
      userId: caller,
    });
    const reportIncome = reportRows.reduce((sum, row) => sum + row.income, 0);
    const reportExpenses = reportRows.reduce(
      (sum, row) => sum + row.expenses,
      0,
    );

    expect(reportIncome).toBe(dashboardResult.income);
    expect(reportExpenses).toBe(dashboardResult.expenses);
  });
});
