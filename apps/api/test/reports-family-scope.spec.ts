import { ReportService } from '@application/dashboard/services/reports.service';
import { ReportRepository } from '@adapters/dashboard/persistence/reports.repository';
import { FamilyScopeService } from '@application/group/family-scope.service';

/**
 * Informes and the dashboard must agree for a family: both include the rows
 * relatives published and convert each owner's bucket into the reader's
 * currency before adding it.
 */
describe('ReportService family scope', () => {
  const caller = 7;
  const relative = 8;

  it('converts each owner before merging monthly totals', async () => {
    const repo = {
      getMonthlyOverviewForRange: jest.fn(async (_start, _end, ownerId) =>
        ownerId === caller
          ? [{ month: 'Dec 2026', monthKey: '2026-12', income: 100, expenses: 20 }]
          : [{ month: 'Dec 2026', monthKey: '2026-12', income: 50, expenses: 10 }],
      ),
    };
    const family = {
      visibleUserIds: jest.fn().mockResolvedValue([caller, relative]),
      ratesFor: jest.fn().mockResolvedValue(new Map([[caller, 1], [relative, 2]])),
    };
    const service = new ReportService(
      repo as unknown as ReportRepository,
      family as unknown as FamilyScopeService,
    );

    const rows = await service.getOverviewForRange({
      start: new Date('2026-12-01'),
      end: new Date('2027-01-01'),
      userId: caller,
    });

    expect(rows).toEqual([
      { month: 'Dec 2026', monthKey: '2026-12', income: 200, expenses: 40 },
    ]);
  });

  it('keeps private relatives out by trusting the visible ids', async () => {
    const repo = {
      getByCategory: jest.fn(),
      getCategoryBreakdowns: jest.fn(async (_start, _end, ownerId) =>
        ownerId === caller
          ? [{ category: 'Food', expenses: 30, income: 0 }]
          : [{ category: 'Food', expenses: 15, income: 0 }],
      ),
    };
    const family = {
      visibleUserIds: jest.fn().mockResolvedValue([caller, relative]),
      ratesFor: jest.fn().mockResolvedValue(new Map([[caller, 1], [relative, 2]])),
    };
    const service = new ReportService(
      repo as unknown as ReportRepository,
      family as unknown as FamilyScopeService,
    );

    const result = await service.getByCategory({
      start: new Date('2026-12-01'),
      end: new Date('2027-01-01'),
      userId: caller,
    });

    expect(family.visibleUserIds).toHaveBeenCalledWith(caller, 'transactions');
    expect(result.expenses).toEqual([{ category: 'Food', total: 60 }]);
  });

  it('derives savings from the same converted family buckets', async () => {
    const repo = {
      getMonthlyOverview: jest.fn(async (_year, ownerId) =>
        ownerId === caller
          ? [{ month: 'Dec', income: 100, expenses: 20 }]
          : [{ month: 'Dec', income: 50, expenses: 10 }],
      ),
    };
    const family = {
      visibleUserIds: jest.fn().mockResolvedValue([caller, relative]),
      ratesFor: jest.fn().mockResolvedValue(new Map([[caller, 1], [relative, 2]])),
    };
    const service = new ReportService(
      repo as unknown as ReportRepository,
      family as unknown as FamilyScopeService,
    );

    const rows = await service.getSavings({ year: 2026, userId: caller });

    // (100 + 50*2) - (20 + 10*2) = 160, in the reader's currency.
    expect(rows).toEqual([{ month: 'Dec', savings: 160 }]);
  });
});
