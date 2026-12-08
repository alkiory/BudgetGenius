import { Test, TestingModule } from '@nestjs/testing';
import { ReportService } from '@application/dashboard/services/reports.service';
import { ReportRepository } from '@adapters/dashboard/persistence/reports.repository';
import { UserRepositoryImpl } from '@adapters/user/persistence/user.repository';
import { FamilyScopeService } from '@application/group/family-scope.service';

/**
 * MVP launch contract: every public method of ReportService must return the
 * underlying repository data without consulting the user's `isPremium` flag.
 */
describe('ReportService — MVP isPremium gate removed (T3.26)', () => {
  let service: ReportService;
  let userRepo: jest.Mocked<UserRepositoryImpl>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReportService,
        {
          provide: ReportRepository,
          useValue: {
            getMonthlyOverview: jest
              .fn()
              .mockResolvedValue([{ month: 'Jan', income: 100, expenses: 50 }]),
            // The repository exposes `getCategoryBreakdowns` (plural) and
            // returns raw aggregate rows (`expenses` / `income`); the
            // service maps them to `{ category, total|amount }`.
            getCategoryBreakdowns: jest
              .fn()
              .mockResolvedValue([{ category: 'Food', expenses: 100, income: 0 }]),
            getWeeklyTrend: jest
              .fn()
              .mockResolvedValue([{ day: 'Mon', amount: 25 }]),
          },
        },
        {
          provide: FamilyScopeService,
          useValue: {
            visibleUserIds: jest.fn().mockResolvedValue([1]),
            ratesFor: jest.fn().mockResolvedValue(new Map([[1, 1]])),
          },
        },
        {
          provide: UserRepositoryImpl,
          useValue: {
            // User intentionally lacks `isPremium` — the test must still pass.
            findById: jest.fn().mockResolvedValue({ id: 1, name: 'Test' }),
          },
        },
      ],
    }).compile();

    service = module.get<ReportService>(ReportService);
    userRepo = module.get(UserRepositoryImpl);
  });

  it('getOverview returns repo data without consulting isPremium', async () => {
    const result = await service.getOverview({ year: 2026, userId: 1 });
    expect(result).toEqual([{ month: 'Jan', income: 100, expenses: 50 }]);
    expect(userRepo.findById).not.toHaveBeenCalled();
  });

  it('getByCategory returns repo data without consulting isPremium', async () => {
    const result = await service.getByCategory({
      start: new Date('2026-01-01'),
      end: new Date('2026-01-31'),
      userId: 1,
    });
    expect(result).toEqual({
      expenses: [{ category: 'Food', total: 100 }],
      incomeSources: [],
    });
    expect(userRepo.findById).not.toHaveBeenCalled();
  });

  it('getWeekly returns repo data without consulting isPremium', async () => {
    const result = await service.getWeekly({ userId: 1 });
    expect(result).toEqual([{ day: 'Mon', amount: 25 }]);
    expect(userRepo.findById).not.toHaveBeenCalled();
  });

  it('getSavings derives the monthly amount without consulting isPremium', async () => {
    const result = await service.getSavings({ year: 2026, userId: 1 });
    expect(result).toEqual([{ month: 'Jan', savings: 50 }]);
    expect(userRepo.findById).not.toHaveBeenCalled();
  });
});
