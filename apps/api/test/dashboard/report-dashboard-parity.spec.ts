import { OverviewService } from '@application/dashboard/services/overview.service';
import { ReportService } from '@application/dashboard/services/reports.service';

/**
 * The two screens that used to disagree: the dashboard mixed the family in and
 * converted currencies while Informes filtered only the caller. Both now read
 * the caller's own ledger, so the same December period has to produce the same
 * total.
 */
describe('dashboard and reports parity', () => {
  const caller = 7;

  it('produce the same total for the same December period', async () => {
    const builder: any = {
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      getRawOne: jest
        .fn()
        .mockResolvedValueOnce({ income: '100' })
        .mockResolvedValueOnce({ expenses: '-20' }),
      getRawMany: jest.fn().mockResolvedValue([]),
    };
    const family = {
      visibleUserIds: jest.fn().mockResolvedValue([caller]),
      groupMemberIds: jest.fn().mockResolvedValue([caller]),
      ratesFor: jest.fn().mockResolvedValue(new Map([[caller, 1]])),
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

    const reports = new ReportService({
      getMonthlyOverviewForRange: jest.fn(async () => [
        { month: 'Dec 2026', monthKey: '2026-12', income: 100, expenses: 20 },
      ]),
    } as never);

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

    expect(dashboardResult.income).toBe(100);
    expect(dashboardResult.expenses).toBe(20);
    expect(reportIncome).toBe(dashboardResult.income);
    expect(reportExpenses).toBe(dashboardResult.expenses);
  });
});
