import { ReportService } from '@application/dashboard/services/reports.service';
import { ReportRepository } from '@adapters/dashboard/persistence/reports.repository';

/**
 * Informes follows the personal rule, like the dashboard: only the caller's
 * own ledger. What the family shares is read in the group panel, so a report
 * can never quietly include somebody else's movements.
 */
describe('ReportService personal scope', () => {
  const caller = 7;

  it('reads only the caller, month by month', async () => {
    const repo = {
      getMonthlyOverviewForRange: jest.fn(async (_start, _end, ownerId) => {
        expect(ownerId).toBe(caller);
        return [
          { month: 'Dec 2026', monthKey: '2026-12', income: 100, expenses: 20 },
        ];
      }),
    };
    const service = new ReportService(repo as unknown as ReportRepository);

    const rows = await service.getOverviewForRange({
      start: new Date('2026-12-01'),
      end: new Date('2027-01-01'),
      userId: caller,
    });

    expect(repo.getMonthlyOverviewForRange).toHaveBeenCalledTimes(1);
    expect(rows).toEqual([
      { month: 'Dec 2026', monthKey: '2026-12', income: 100, expenses: 20 },
    ]);
  });

  it('breaks spending down from the caller only', async () => {
    const repo = {
      getCategoryBreakdowns: jest.fn(async () => [
        { category: 'Food', expenses: 30, income: 0 },
      ]),
    };
    const service = new ReportService(repo as unknown as ReportRepository);

    const result = await service.getByCategory({
      start: new Date('2026-12-01'),
      end: new Date('2027-01-01'),
      userId: caller,
    });

    expect(repo.getCategoryBreakdowns).toHaveBeenCalledTimes(1);
    expect(repo.getCategoryBreakdowns).toHaveBeenCalledWith(
      expect.any(Date),
      expect.any(Date),
      caller,
    );
    expect(result.expenses).toEqual([{ category: 'Food', total: 30 }]);
  });

  it('derives savings from that same ledger', async () => {
    const repo = {
      getMonthlyOverview: jest.fn(async () => [
        { month: 'Dec', income: 100, expenses: 20 },
      ]),
    };
    const service = new ReportService(repo as unknown as ReportRepository);

    const rows = await service.getSavings({ year: 2026, userId: caller });

    expect(rows).toEqual([{ month: 'Dec', savings: 80 }]);
  });
});
