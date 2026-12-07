import { Test, TestingModule } from '@nestjs/testing';
import { OverviewService } from '@application/dashboard/services/overview.service';
import { OverviewRepository } from '@adapters/dashboard/persistence/overview.repository';
import { TransactionRepository } from '@adapters/dashboard/persistence/transaction.repository';
import { FamilyScopeService } from '@application/group/family-scope.service';
import { UserSettingsService } from '@application/user/user-settings.service';
import { DataSource } from 'typeorm';

describe('OverviewService - recent summary', () => {
  let service: OverviewService;
  let repo: jest.Mocked<OverviewRepository>;
  let txRepo: jest.Mocked<TransactionRepository>;

  const aggregateMock = { income: 1500, expense: 800, net: 700 };
  const txSliceMock = [
    {
      id: 1,
      date: new Date('2025-05-12'),
      description: 'Groceries',
      category: 'Food',
      amount: -42.3,
      status: 'Completed',
    },
    {
      id: 2,
      date: new Date('2025-05-10'),
      description: 'Salary',
      category: 'Salary',
      amount: 1500,
      status: 'Completed',
    },
  ];

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OverviewService,
        { provide: DataSource, useValue: {} },
        {
          provide: OverviewRepository,
          useValue: {
            getAggregate: jest.fn().mockResolvedValue(aggregateMock),
            getExpensesByCategory: jest.fn().mockResolvedValue([]),
          },
        },
        {
          provide: UserSettingsService,
          useValue: {
            getOrCreateSettings: jest
              .fn()
              .mockResolvedValue({ timezone: 'UTC' }),
          },
        },
        {
          provide: FamilyScopeService,
          useValue: {
            visibleUserIds: jest.fn(async (id: number) => [id]),
            groupMemberIds: jest.fn(async () => [42]),
            ratesFor: jest.fn(),
          },
        },
        {
          provide: TransactionRepository,
          useValue: {
            findAndCount: jest.fn().mockResolvedValue({
              transactions: txSliceMock as any,
              meta: { total: 2, offset: 0, limit: 50, nextOffset: null },
            }),
          },
        },
      ],
    }).compile();

    service = module.get<OverviewService>(OverviewService);
    repo = module.get(OverviewRepository);
    txRepo = module.get(TransactionRepository);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should compose recent slice + aggregate into RecentSummary shape', async () => {
    const result = await service.getRecentSummary(7, 50);

    expect(result).toEqual({
      transactions: txSliceMock,
      aggregate: aggregateMock,
    });
  });

  it('should pass the visible accounts to OverviewRepository.getAggregate', async () => {
    await service.getRecentSummary(42, 25);

    expect(repo.getAggregate).toHaveBeenCalledWith(
      [42],
      expect.any(String),
      expect.any(String),
      false,
    );
  });

  it('should pass userId + limit to TransactionRepository.findAndCount', async () => {
    await service.getRecentSummary(42, 25);

    expect(txRepo.findAndCount).toHaveBeenCalledWith({
      offset: 0,
      limit: 25,
      userId: 42,
      userIds: [42],
      sharedOnly: false,
    });
  });

  it('should read only the published rows when the family panel asks for them', async () => {
    (service as any).family.groupMemberIds.mockResolvedValue([42, 7]);

    await service.getRecentSummary(42, 25, {}, 'group');

    expect(txRepo.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({ userIds: [42, 7], sharedOnly: true }),
    );
    expect(repo.getAggregate).toHaveBeenCalledWith(
      [42, 7],
      expect.any(String),
      expect.any(String),
      true,
    );
  });

  it('should pass caller-provided limit through unchanged', async () => {
    await service.getRecentSummary(1, 50);
    expect(txRepo.findAndCount).toHaveBeenCalledWith({
      offset: 0,
      limit: 50,
      userId: 1,
      userIds: [1],
      sharedOnly: false,
    });
  });

  it('converts foreign buckets and rows into the reader currency', async () => {
    const family = (
      service as unknown as {
        family: {
          visibleUserIds: jest.Mock;
          ratesFor: jest.Mock;
        };
      }
    ).family;
    family.visibleUserIds.mockResolvedValue([7, 8]);
    family.ratesFor.mockResolvedValue(
      new Map([
        [7, 1],
        [8, 2],
      ]),
    );
    repo.getAggregateByUser = jest.fn().mockResolvedValue([
      { userId: 7, income: 100, expense: 20, net: 80 },
      { userId: 8, income: 50, expense: 10, net: 40 },
    ]);
    txRepo.findAndCount.mockResolvedValue({
      transactions: [{ ...txSliceMock[0], owner: { userId: 8 } } as any],
      meta: {} as any,
    });

    const result = await service.getRecentSummary(7, 50);

    // 100 + 50*2 and 20 + 10*2, in the caller's currency.
    expect(result.aggregate).toEqual({
      income: 200,
      expense: 40,
      net: 160,
    });
    expect(result.transactions[0].amount).toBe(-84.6);
  });

  it('should kick off both lookups before either resolves', async () => {
    const startedAt: { aggregate?: number; slice?: number } = {};
    repo.getAggregate.mockImplementation(async () => {
      startedAt.aggregate = Date.now();
      // 20ms delay so the slice timestamp would be recorded AFTER the
      // aggregate resolves IF the calls were sequential. With Promise.all
      // both timestamps are recorded synchronously before the first await.
      await new Promise((r) => setTimeout(r, 20));
      return aggregateMock;
    });
    txRepo.findAndCount.mockImplementation(async () => {
      startedAt.slice = Date.now();
      return { transactions: txSliceMock as any, meta: {} as any };
    });

    await service.getRecentSummary(1, 50);

    // Both timestamps recorded, AND slice started before aggregate would
    // have resolved. Proves parallel dispatch (sequential would record
    // slice AFTER 20ms).
    expect(startedAt.aggregate).toBeDefined();
    expect(startedAt.slice).toBeDefined();
    expect(startedAt.slice).toBeLessThanOrEqual(
      (startedAt.aggregate ?? 0) + 20,
    );
  });
});
