import { Test, TestingModule } from '@nestjs/testing';
import { BudgetService } from '@application/dashboard/services/budget.service';
import { BudgetRepository } from '@adapters/dashboard/persistence/budget.repository';
import { FamilyScopeService } from '@application/group/family-scope.service';
import { UserRepositoryImpl } from '@adapters/user/persistence/user.repository';
import {
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { LoggingService } from '@infrastructure/log/logger.service';
import { DataSource, QueryFailedError } from 'typeorm';
import { BUDGET_CATEGORY_UNIQUE_CONSTRAINT_NAME } from '@domain/dashboard/budget-category.entity';

// Full mock User object matching the User entity
const mockUser = {
  id: 1,
  name: 'Test User',
  surname: 'Test User',
  email: 'test@test.com',
  password: '#Test123',
  authProvider: 'email' as const,
  role: 'user',
  refreshToken: null,
  // isPremium is dormant for MVP launch; defaults to true at the DB column level.
  // Kept in the mock so the literal satisfies the `User` type passthrough (T3.13).
  isPremium: true,
  budgets: [],
  comparePassword: jest.fn(),
  hashPassword: jest.fn(),
  createdAt: new Date(),
  updatedAt: new Date(),
  transactions: [],
  expenseCategories: [],
  savingGoals: [],
  overviews: [],
  settings: [],
  incomes: [],
};

// Full mock User used as the `user` property on Budget entities
const budgetUser = {
  id: 1,
  name: 'Test User',
  surname: 'Test User',
  email: 'test@test.com',
  password: '#Test123',
  authProvider: 'email' as const,
  role: 'user',
  refreshToken: null,
  // Defaults to true post-migration (see IspremiumDefaultTrue).
  isPremium: true,
  budgets: [] as any[],
  comparePassword: jest.fn(),
  hashPassword: jest.fn(),
  createdAt: new Date(),
  updatedAt: new Date(),
  transactions: [],
  expenseCategories: [],
  savingGoals: [],
  overviews: [],
  settings: [],
  incomes: [],
};

// Full mock Budget used as the `budget` property on BudgetCategory entities
const categoryBudget = {
  id: 1,
  name: 'Monthly Budget',
  type: 'spending' as const,
  period: 'Weekly',
  startDate: new Date('2026-06-01'),
  endDate: new Date('2026-06-30'),
  totalAllocated: 550,
  totalSpent: 50,
  createdAt: new Date(),
  updatedAt: new Date(),
  user: budgetUser,
  categories: [],
};

// Full mock BudgetCategory
const buildCategory = (overrides: Partial<typeof mockCategoryShape> = {}) => {
  // Legacy fixtures only declare `spent`; before the manual/transaction
  // split that value WAS the manual baseline. Mirror it into manualSpent
  // unless a test is explicitly exercising the split.
  return {
    ...mockCategoryShape,
    ...(overrides.spent !== undefined && overrides.manualSpent === undefined
      ? { manualSpent: overrides.spent }
      : {}),
    ...overrides,
  };
};

const mockCategoryShape = {
  id: 1,
  name: 'Medical',
  allocated: 550,
  spent: 250,
  manualSpent: 250,
  createdAt: new Date(),
  updatedAt: new Date(),
  budget: { ...categoryBudget },
};

// Full mock Budget
const buildBudget = (overrides: Partial<typeof mockBudgetShape> = {}) => ({
  ...mockBudgetShape,
  ...overrides,
});

const mockBudgetShape = {
  id: 1,
  name: 'Monthly Budget',
  type: 'spending' as 'spending' | 'savings',
  isShared: false,
  period: 'Weekly',
  startDate: new Date('2026-06-01'),
  endDate: new Date('2026-06-30'),
  totalAllocated: 550,
  totalSpent: 50,
  createdAt: new Date(),
  updatedAt: new Date(),
  user: { ...budgetUser },
  categories: [{ ...mockCategoryShape }],
};

describe('BudgetService', () => {
  let service: BudgetService;
  let repo: jest.Mocked<BudgetRepository>;
  let userRepo: jest.Mocked<UserRepositoryImpl>;
  let logger: jest.Mocked<LoggingService>;
  let family: {
    visibleUserIds: jest.Mock;
    groupMemberIds: jest.Mock;
    ratesFor: jest.Mock;
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BudgetService,
        {
          provide: BudgetRepository,
          useValue: {
            countByUser: jest.fn(),
            createBudget: jest.fn(),
            createBudgetCategory: jest.fn(),
            findByUser: jest.fn(),
            findByUsers: jest.fn(),
            findById: jest.fn(),
            findByBudgetId: jest.fn(),
            getBudgetCategory: jest.fn(),
            findCategotyQuery: jest.fn(),
            sumExpenseAmountsByBudget: jest.fn().mockResolvedValue([]),
            sumLinkedSavingsByCategory: jest.fn().mockResolvedValue([]),
            updateBudget: jest.fn(),
            updateBudgetCategory: jest.fn(),
            contributeToBudgetCategory: jest.fn(),
            findContributions: jest.fn().mockResolvedValue([]),
            recalculateBudgetTotals: jest.fn(),
            deleteBudgetCategory: jest.fn(),
            deleteBudget: jest.fn(),
            linkUnlinkedTransactionsToCategory: jest.fn(),
            findReconciliationRows: jest.fn(),
            setTransactionBudgetCategory: jest.fn(),
          },
        },
        {
          provide: UserRepositoryImpl,
          useValue: {
            findById: jest.fn(),
          },
        },
        {
          provide: LoggingService,
          useValue: {
            log: jest.fn(),
            warn: jest.fn(),
            error: jest.fn(),
          },
        },
        // Contribute-savings opens a DB transaction; these specs exercise the
        // read/update paths, so an inert DataSource is enough.
        { provide: DataSource, useValue: {} },
        // No family in these specs: the caller is the only visible account.
        // Tests that need a relative override these mocks explicitly.
        {
          provide: FamilyScopeService,
          useValue: {
            visibleUserIds: jest.fn(async (id: number) => [id]),
            groupMemberIds: jest.fn(async (id: number) => [id]),
            ratesFor: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<BudgetService>(BudgetService);
    repo = module.get(BudgetRepository);
    // The family read asks for a list of owners; these specs queue the answer
    // on `findByUser`, so route the list call through it.
    (
      repo as unknown as { findByUsers: jest.Mock }
    ).findByUsers.mockImplementation(async () =>
      (repo as unknown as { findByUser: jest.Mock }).findByUser(),
    );
    userRepo = module.get(UserRepositoryImpl);
    logger = module.get(LoggingService);
    family = module.get(FamilyScopeService) as unknown as {
      visibleUserIds: jest.Mock;
      groupMemberIds: jest.Mock;
      ratesFor: jest.Mock;
    };
  });

  describe('createBudget', () => {
    it('should create a budget even when totalSpent exceeds totalAllocated', async () => {
      repo.countByUser.mockResolvedValue(0);
      userRepo.findById.mockResolvedValue({ ...mockUser, budgets: [] });
      repo.createBudget.mockResolvedValue(buildBudget());

      const dto = {
        name: 'Over Budget Test',
        period: 'Monthly',
        startDate: new Date('2026-01-01'),
        endDate: new Date('2026-01-31'),
        totalAllocated: 500,
        totalSpent: 600, // spent > allocated — previously would throw
        categories: [{ name: 'Medical', allocated: 500, spent: 600 }],
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const result = await service.createBudget(1, dto);

      expect(result).toBeDefined();
      expect(repo.createBudget).toHaveBeenCalled();
    });

    it('should still reject duplicate budget names', async () => {
      const existingBudget = buildBudget({ id: 2, name: 'Duplicate Budget' });
      repo.countByUser.mockResolvedValue(1);
      userRepo.findById.mockResolvedValue({
        ...mockUser,
        budgets: [existingBudget],
      });

      const dto = {
        name: 'Duplicate Budget',
        period: 'Monthly',
        startDate: new Date('2026-01-01'),
        endDate: new Date('2026-01-31'),
        totalAllocated: 500,
        totalSpent: 0,
        categories: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      await expect(service.createBudget(1, dto)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('getBudgets', () => {
    it('should return budgets even when totalSpent exceeds totalAllocated', async () => {
      const overBudgetCategory = buildCategory({ spent: 850, allocated: 550 });
      const overBudgetBudget = buildBudget({
        totalSpent: 50, // stale DB value, will be recalculated
        totalAllocated: 550,
        categories: [overBudgetCategory],
      });

      repo.findByUser.mockResolvedValue([overBudgetBudget]);
      userRepo.findById.mockResolvedValue({
        ...mockUser,
        budgets: [overBudgetBudget],
      });

      const result = await service.getBudgets(1);

      // Should NOT throw — recalculation should happen
      expect(result).toHaveLength(1);
      // totalSpent should be recalculated from categories: 850
      expect(result[0].totalSpent).toBe(850);
      // totalAllocated should be recalculated from categories: 550
      expect(result[0].totalAllocated).toBe(550);
    });

    it('should recalculate totalSpent and totalAllocated from categories over stale DB values', async () => {
      const categories = [
        buildCategory({ id: 1, name: 'Food', allocated: 300, spent: 250 }),
        buildCategory({ id: 2, name: 'Transport', allocated: 200, spent: 180 }),
      ];
      const budget = buildBudget({
        totalSpent: 100, // stale DB value
        totalAllocated: 999, // stale DB value, will be overridden
        categories,
      });

      repo.findByUser.mockResolvedValue([budget]);
      userRepo.findById.mockResolvedValue({
        ...mockUser,
        budgets: [budget],
      });

      const result = await service.getBudgets(1);

      // Both should be recalculated from categories, not from stale DB values
      expect(result[0].totalSpent).toBe(430); // 250 + 180
      expect(result[0].totalAllocated).toBe(500); // 300 + 200, overrides stale 999
    });

    it('should add transaction spending on top of the manual baseline (spending budget)', async () => {
      const category = buildCategory({
        id: 1,
        name: 'Medical',
        allocated: 500,
        spent: 100,
        manualSpent: 100,
      });
      const budget = buildBudget({
        id: 1,
        type: 'spending',
        categories: [category],
      });

      repo.findByUser.mockResolvedValue([budget]);
      repo.sumExpenseAmountsByBudget.mockResolvedValue([
        { budgetId: 1, category: 'medical', userId: 1, total: 50 },
      ]);
      userRepo.findById.mockResolvedValue({
        ...mockUser,
        budgets: [budget],
      });

      const result = await service.getBudgets(1);

      expect(result[0].categories[0].manualSpent).toBe(100);
      expect(result[0].categories[0].transactionSpent).toBe(50);
      expect(result[0].categories[0].spent).toBe(150);
      expect(result[0].totalSpent).toBe(150);
    });

    it('should ignore transaction spending for savings budgets', async () => {
      const category = buildCategory({
        id: 1,
        name: 'Transport',
        allocated: 1000,
        spent: 400,
        manualSpent: 400,
      });
      const budget = buildBudget({
        id: 1,
        type: 'savings',
        categories: [category],
      });

      repo.findByUser.mockResolvedValue([budget]);
      repo.sumExpenseAmountsByBudget.mockResolvedValue([
        { budgetId: 1, category: 'transport', userId: 1, total: 75 },
      ]);
      userRepo.findById.mockResolvedValue({
        ...mockUser,
        budgets: [budget],
      });

      const result = await service.getBudgets(1);

      expect(result[0].categories[0].transactionSpent).toBe(0);
      expect(result[0].categories[0].spent).toBe(400);
      expect(result[0].totalSpent).toBe(400);
    });

    it('converts a relative budget once, including a missing manual baseline', async () => {
      const foreignCategory = buildCategory({
        id: 11,
        name: 'Food',
        allocated: 100,
        spent: 50,
        manualSpent: null as any,
      });
      const foreignBudget = buildBudget({
        id: 9,
        user: { ...budgetUser, id: 2 },
        categories: [foreignCategory],
      });

      family.visibleUserIds.mockResolvedValue([1, 2]);
      family.ratesFor.mockResolvedValue(
        new Map([
          [1, 1],
          [2, 2],
        ]),
      );
      repo.findByUsers.mockResolvedValue([foreignBudget]);
      repo.sumExpenseAmountsByBudget.mockResolvedValue([
        { budgetId: 9, category: 'food', userId: 2, total: 100 },
      ]);
      userRepo.findById.mockResolvedValue(mockUser);

      const result = await service.getBudgets(1);

      // Manual baseline is converted from the raw 50, not from the already
      // converted spent value; the ledger row is converted only once too.
      expect(result[0].categories[0].allocated).toBe(200);
      expect(result[0].categories[0].manualSpent).toBe(100);
      expect(result[0].categories[0].transactionSpent).toBe(200);
      expect(result[0].categories[0].spent).toBe(300);
      expect(result[0].totalSpent).toBe(300);
      expect(result[0].totalAllocated).toBe(200);
    });

    it('shared budget: the creator reads a spending contribution in their own currency', async () => {
      const category = buildCategory({
        id: 11,
        name: 'Food',
        allocated: 300,
        spent: 100,
        manualSpent: 100,
      });
      const shared = buildBudget({
        id: 9,
        isShared: true,
        user: { ...budgetUser, id: 1 },
        categories: [category],
      });

      // The member keeps their money in another currency. The row was
      // written as 40 in the member's unit, so the creator reads it as 20.
      family.groupMemberIds.mockResolvedValue([1, 2]);
      family.ratesFor.mockResolvedValue(
        new Map([
          [1, 1],
          [2, 0.5],
        ]),
      );
      repo.findByUser.mockResolvedValue([shared]);
      repo.sumExpenseAmountsByBudget.mockResolvedValue([
        { budgetId: 9, category: 'food', userId: 2, total: 40 },
      ]);
      userRepo.findById.mockResolvedValue(mockUser);

      const result = await service.getBudgets(1);

      // The creator's baseline stays as stored; only the member row converts.
      expect(result[0].categories[0].allocated).toBe(300);
      expect(result[0].categories[0].manualSpent).toBe(100);
      expect(result[0].categories[0].transactionSpent).toBe(20);
      expect(result[0].categories[0].spent).toBe(120);
    });

    it('shared savings budget: the creator reads a member deposit in their own currency', async () => {
      const category = buildCategory({
        id: 12,
        name: 'Travel',
        allocated: 1000,
        spent: 0,
        manualSpent: 0,
      });
      const shared = buildBudget({
        id: 10,
        type: 'savings',
        isShared: true,
        user: { ...budgetUser, id: 1 },
        categories: [category],
      });

      family.groupMemberIds.mockResolvedValue([1, 2]);
      family.ratesFor.mockResolvedValue(
        new Map([
          [1, 1],
          [2, 0.5],
        ]),
      );
      repo.findByUser.mockResolvedValue([shared]);
      repo.sumLinkedSavingsByCategory.mockResolvedValue([
        { categoryId: 12, userId: 2, total: 400 },
      ]);
      userRepo.findById.mockResolvedValue(mockUser);

      const result = await service.getBudgets(1);

      expect(result[0].categories[0].manualSpent).toBe(0);
      expect(result[0].categories[0].transactionSpent).toBe(200);
      expect(result[0].categories[0].spent).toBe(200);
      expect(result[0].totalSpent).toBe(200);
    });

    it('should return empty array when user has no budgets', async () => {
      userRepo.findById.mockResolvedValue(mockUser);
      repo.findByUser.mockResolvedValue([]);

      const result = await service.getBudgets(1);
      expect(result).toEqual([]);
    });
  });

  describe('updateBudget', () => {
    it('should update budget even when category.spent exceeds category.allocated', async () => {
      repo.findById.mockResolvedValue(buildBudget());
      userRepo.findById.mockResolvedValue({
        ...mockUser,
        budgets: [buildBudget()],
      });
      repo.updateBudget.mockResolvedValue(buildBudget());

      const dto = {
        id: 1,
        name: 'Monthly Budget',
        totalAllocated: 550,
        totalSpent: 850,
        startDate: new Date('2026-06-01'),
        endDate: new Date('2026-06-30'),
        categories: [
          { id: 1, name: 'Medical', allocated: 550, spent: 850 }, // spent > allocated
        ],
      };

      // Should NOT throw BadRequestException
      const result = await service.updateBudget(1, dto);

      expect(result).toBeDefined();
      expect(repo.updateBudget).toHaveBeenCalled();
    });

    it('should still reject invalid date ranges', async () => {
      repo.findById.mockResolvedValue(buildBudget());
      userRepo.findById.mockResolvedValue({
        ...mockUser,
        budgets: [buildBudget()],
      });

      const dto = {
        id: 1,
        startDate: new Date('2026-06-30'),
        endDate: new Date('2026-06-01'), // end before start
      };

      await expect(service.updateBudget(1, dto)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should reject an endDate earlier than the stored startDate on a partial update', async () => {
      const existing = buildBudget({
        id: 1,
        startDate: new Date('2026-06-15'),
        endDate: new Date('2026-06-30'),
      });
      repo.findById.mockResolvedValue(existing);
      userRepo.findById.mockResolvedValue({
        ...mockUser,
        budgets: [existing],
      });

      // No `startDate` in the payload: the comparison must use the stored one.
      await expect(
        service.updateBudget(1, {
          id: 1,
          endDate: new Date('2026-06-10'),
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(repo.updateBudget).not.toHaveBeenCalled();
    });

    it('should compare a stored date string with a DTO Date on a partial update', async () => {
      // Postgres `date` columns hydrate as `YYYY-MM-DD` strings even though
      // the entity type says Date; `Date < string` is always false.
      const existing = buildBudget({
        id: 1,
        startDate: '2026-06-15' as unknown as Date,
        endDate: '2026-06-30' as unknown as Date,
      });
      repo.findById.mockResolvedValue(existing);
      userRepo.findById.mockResolvedValue({
        ...mockUser,
        budgets: [existing],
      });

      await expect(
        service.updateBudget(1, {
          id: 1,
          endDate: new Date('2026-06-10'),
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(repo.updateBudget).not.toHaveBeenCalled();
    });
  });

  describe('updateBudgetCategory', () => {
    it('should update category spent and recalculate parent budget totalSpent', async () => {
      const existingCategory = buildCategory({
        id: 1,
        allocated: 550,
        spent: 250,
        budget: { ...categoryBudget, id: 1 },
      });

      const budgetWithUpdatedCategory = buildBudget({
        id: 1,
        totalSpent: 250,
        totalAllocated: 550,
        categories: [buildCategory({ ...existingCategory, spent: 850 })],
      });

      repo.getBudgetCategory.mockResolvedValue(existingCategory);
      userRepo.findById.mockResolvedValue(mockUser);
      repo.updateBudgetCategory.mockResolvedValue({
        ...existingCategory,
        spent: 850,
      });
      // After update, recalculate loads budget with categories
      repo.findById.mockResolvedValue(budgetWithUpdatedCategory);
      repo.updateBudget.mockResolvedValue(budgetWithUpdatedCategory);

      const dto = { id: 1, name: 'Medical', allocated: 550, spent: 850 };

      const result = await service.updateBudgetCategory(1, dto);

      expect(result.spent).toBe(850);
      expect(repo.findById).toHaveBeenCalledWith(1, 1); // budget id + userId from category owner
      expect(repo.updateBudget).toHaveBeenCalled();
    });

    it('records the creator add as a ledger row so it shows in the movements list', async () => {
      const existingCategory = buildCategory({
        id: 1,
        allocated: 550,
        spent: 250,
        manualSpent: 250,
        budget: { ...categoryBudget, id: 1 },
      });

      repo.getBudgetCategory.mockResolvedValue(existingCategory);
      userRepo.findById.mockResolvedValue(mockUser);
      repo.findById.mockResolvedValue(
        buildBudget({ id: 1, categories: [existingCategory] }),
      );
      repo.updateBudget.mockResolvedValue({} as any);

      const manager = {
        create: jest.fn((_entity, data) => ({ ...data })),
        save: jest.fn(async (_entity, value) => value),
      };
      (service as unknown as { dataSource: unknown }).dataSource = {
        transaction: jest.fn(async (callback: Function) => callback(manager)),
      };

      await service.updateBudgetCategory(1, { id: 1, manualSpent: 300 });

      // Only the difference becomes a row: the 250 baseline stays put.
      expect(manager.create).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          amount: -50,
          budgetCategoryId: 1,
          category: 'Medical',
        }),
      );
      expect(repo.updateBudgetCategory).not.toHaveBeenCalled();
    });

    it('dates the creator add inside the budget window so both views count it', async () => {
      // Window is June 2026 and today is not in it: a row dated today would
      // drop out of every date-based view of a budget that already closed.
      const existingCategory = buildCategory({
        id: 1,
        spent: 0,
        manualSpent: 0,
        budget: { ...categoryBudget, id: 1 },
      });

      repo.getBudgetCategory.mockResolvedValue(existingCategory);
      userRepo.findById.mockResolvedValue(mockUser);
      repo.findById.mockResolvedValue(
        buildBudget({ id: 1, categories: [existingCategory] }),
      );
      repo.updateBudget.mockResolvedValue({} as any);

      const manager = {
        create: jest.fn((_entity, data) => ({ ...data })),
        save: jest.fn(async (_entity, value) => value),
      };
      (service as unknown as { dataSource: unknown }).dataSource = {
        transaction: jest.fn(async (callback: Function) => callback(manager)),
      };

      await service.updateBudgetCategory(1, { id: 1, manualSpent: 100 });

      const row = manager.create.mock.calls[0][1];
      expect(row.date.toISOString().slice(0, 10)).toBe('2026-06-30');
      expect(row.amount).toBe(-100);
    });

    it('keeps the current day when it falls inside the budget window', async () => {
      const today = new Date();
      const existingCategory = buildCategory({
        id: 1,
        spent: 0,
        manualSpent: 0,
        budget: {
          ...categoryBudget,
          id: 1,
          startDate: new Date(today.getTime() - 86_400_000),
          endDate: new Date(today.getTime() + 86_400_000),
        },
      });

      repo.getBudgetCategory.mockResolvedValue(existingCategory);
      userRepo.findById.mockResolvedValue(mockUser);
      repo.findById.mockResolvedValue(
        buildBudget({ id: 1, categories: [existingCategory] }),
      );
      repo.updateBudget.mockResolvedValue({} as any);

      const manager = {
        create: jest.fn((_entity, data) => ({ ...data })),
        save: jest.fn(async (_entity, value) => value),
      };
      (service as unknown as { dataSource: unknown }).dataSource = {
        transaction: jest.fn(async (callback: Function) => callback(manager)),
      };

      await service.updateBudgetCategory(1, { id: 1, manualSpent: 40 });

      const row = manager.create.mock.calls[0][1];
      expect(row.date.toISOString().slice(0, 10)).toBe(
        today.toISOString().slice(0, 10),
      );
    });

    it('should handle overspend without error — spent can exceed allocated', async () => {
      const category = buildCategory({
        id: 1,
        allocated: 550,
        spent: 250,
        budget: { ...categoryBudget, id: 1 },
      });

      repo.getBudgetCategory.mockResolvedValue(category);
      userRepo.findById.mockResolvedValue(mockUser);
      repo.updateBudgetCategory.mockResolvedValue({ ...category, spent: 1200 });
      repo.findById.mockResolvedValue(
        buildBudget({
          categories: [buildCategory({ ...category, spent: 1200 })],
        }),
      );
      repo.updateBudget.mockResolvedValue({} as any);

      const dto = { id: 1, name: 'Medical', allocated: 550, spent: 1200 };

      // Should NOT throw — users can spend whatever they want
      const result = await service.updateBudgetCategory(1, dto);

      expect(result.spent).toBe(1200);
    });

    it('should still reject non-existent category', async () => {
      repo.getBudgetCategory.mockRejectedValue(
        new NotFoundException('Category 999 not found'),
      );

      await expect(
        service.updateBudgetCategory(1, {
          id: 999,
          name: 'Ghost',
          allocated: 0,
          spent: 100,
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('ownership/cross-user isolation', () => {
    const userAId = 1;
    // List of canonical test-id constants. `foreignBudgetId` and
    // `foreignCategoryId` are owned by a hypothetical userB (not the
    // current caller) and serve as negative-test inputs across this
    // describe. Their declared `userB` ownership is documented but no
    // userB id is needed in the test bodies — the foreignness is the
    // signal, not a peer user's id.
    const foreignBudgetId = 999; // owned by userB (foreign to userAId)
    const foreignCategoryId = 888; // inside userB's budget
    // Canonical shape of the freshly-created category. Referenced from
    // BOTH the `repo.createBudgetCategory.mockResolvedValue(...)` payload
    // AND the post-create `repo.findById.mockResolvedValue(...)`
    // categories list, so a future intent-change locks both mocks at once
    // (otherwise they'd drift and silently mask a wiring regression).
    const newCategoryShape = {
      id: 42,
      name: 'NewCategory',
      spent: 30,
      allocated: 100,
    };

    beforeEach(() => {
      userRepo.findById.mockResolvedValue({
        ...mockUser,
        budgets: [buildBudget({ id: 1, user: { id: userAId, ...budgetUser } })],
      });
    });

    it('getBudget: foreign-id attempt does not return the row', async () => {
      // Repo throws on miss (no foreign row visible) — defence in depth.
      repo.findById.mockRejectedValue(
        new NotFoundException(`Budget ${foreignBudgetId} not found`),
      );

      await expect(service.getBudget(foreignBudgetId, userAId)).rejects.toThrow(
        NotFoundException,
      );

      expect(repo.findById).toHaveBeenCalledWith(foreignBudgetId, userAId);
    });

    it('getBudgetCategory: foreign-id attempt does not return the row', async () => {
      repo.getBudgetCategory.mockRejectedValue(
        new NotFoundException(`Budget category ${foreignCategoryId} not found`),
      );

      await expect(
        service.getBudgetCategory(foreignCategoryId, userAId),
      ).rejects.toThrow(NotFoundException);
      expect(repo.getBudgetCategory).toHaveBeenCalledWith(
        foreignCategoryId,
        userAId,
      );
    });

    it('updateBudget: attempt to mutate an invisible budget is rejected', async () => {
      repo.findById.mockRejectedValue(
        new NotFoundException(`Budget ${foreignBudgetId} not found`),
      );
      repo.findByUser.mockResolvedValue([]);

      const dto = {
        id: foreignBudgetId,
        name: 'Hijacked',
        totalAllocated: 1000,
        totalSpent: 0,
        startDate: new Date('2026-01-01'),
        endDate: new Date('2026-01-31'),
        categories: [],
      };

      await expect(service.updateBudget(userAId, dto)).rejects.toThrow(
        NotFoundException,
      );

      // Repo.updateBudget must NEVER be reached once findById throws.
      expect(repo.updateBudget).not.toHaveBeenCalled();
    });

    it('updateBudget: a shared budget owned by another member answers 403', async () => {
      repo.findById.mockRejectedValue(
        new NotFoundException(`Budget ${foreignBudgetId} not found`),
      );
      family.visibleUserIds.mockResolvedValue([userAId, 2]);
      repo.findByUser.mockResolvedValue([
        buildBudget({ id: foreignBudgetId, user: { ...budgetUser, id: 2 } }),
      ]);

      await expect(
        service.updateBudget(userAId, {
          id: foreignBudgetId,
          name: 'Hijacked',
          totalAllocated: 1000,
          totalSpent: 0,
          startDate: new Date('2026-01-01'),
          endDate: new Date('2026-01-31'),
          categories: [],
        }),
      ).rejects.toThrow(ForbiddenException);

      expect(repo.updateBudget).not.toHaveBeenCalled();
    });

    it('updateBudgetCategory: attempt to mutate a foreign category is rejected', async () => {
      repo.getBudgetCategory.mockRejectedValue(
        new NotFoundException(`Category ${foreignCategoryId} not found`),
      );

      const dto = {
        id: foreignCategoryId,
        name: 'Hijacked',
        allocated: 1000,
        spent: 0,
      };

      await expect(service.updateBudgetCategory(userAId, dto)).rejects.toThrow(
        NotFoundException,
      );
      expect(repo.updateBudgetCategory).not.toHaveBeenCalled();
      // Recompute side-effect must also be skipped.
      expect(repo.findById).not.toHaveBeenCalled();
    });

    it('deleteBudget: an invisible budget is a NotFoundException (no repo delete)', async () => {
      repo.findById.mockRejectedValue(
        new NotFoundException(`Budget ${foreignBudgetId} not found`),
      );
      repo.findByUser.mockResolvedValue([]);

      await expect(
        service.deleteBudget(userAId, foreignBudgetId),
      ).rejects.toThrow(NotFoundException);

      expect(repo.deleteBudget).not.toHaveBeenCalled();
    });

    it('deleteBudget: a shared budget owned by another member answers 403', async () => {
      repo.findById.mockRejectedValue(
        new NotFoundException(`Budget ${foreignBudgetId} not found`),
      );
      family.visibleUserIds.mockResolvedValue([userAId, 2]);
      repo.findByUser.mockResolvedValue([
        buildBudget({ id: foreignBudgetId, user: { ...budgetUser, id: 2 } }),
      ]);

      await expect(
        service.deleteBudget(userAId, foreignBudgetId),
      ).rejects.toThrow(ForbiddenException);

      expect(repo.deleteBudget).not.toHaveBeenCalled();
    });

    it('deleteBudgetCategory: foreign-id attempt is a service-level NotFoundException (no repo delete)', async () => {
      // Production path: the service-layer pre-delete lookup rejects
      // the foreign id with NotFoundException BEFORE reaching the repo.
      // This is what the user sees as a clean 404 (not the 500 that the
      // buggy nested-WHERE delete used to throw at the SQL-driver layer).
      repo.getBudgetCategory.mockRejectedValue(
        new NotFoundException(`Budget category ${foreignCategoryId} not found`),
      );

      repo.findByUser.mockResolvedValue([]);

      await expect(
        service.deleteBudgetCategory(userAId, foreignCategoryId),
      ).rejects.toThrow(NotFoundException);
      // Defensive belt-and-suspenders: the repo never sees a category
      // id that wouldn't belong to the user.
      expect(repo.deleteBudgetCategory).not.toHaveBeenCalled();
    });

    it('deleteBudgetCategory: a category in a shared budget answers 403', async () => {
      const sharedCategory = buildCategory({ id: foreignCategoryId });
      repo.getBudgetCategory.mockRejectedValue(
        new NotFoundException(`Budget category ${foreignCategoryId} not found`),
      );
      family.visibleUserIds.mockResolvedValue([userAId, 2]);
      repo.findByUser.mockResolvedValue([
        buildBudget({
          id: foreignBudgetId,
          user: { ...budgetUser, id: 2 },
          categories: [sharedCategory],
        }),
      ]);

      await expect(
        service.deleteBudgetCategory(userAId, foreignCategoryId),
      ).rejects.toThrow(ForbiddenException);

      expect(repo.deleteBudgetCategory).not.toHaveBeenCalled();
    });

    /** Shared-budget fixture: the member sees a category owned by user 2. */
    const prepareSharedCategory = (overrides: Record<string, unknown> = {}) => {
      const sharedCategory = buildCategory({
        id: foreignCategoryId,
        manualSpent: 0,
        spent: 0,
        ...overrides,
      });
      repo.getBudgetCategory.mockRejectedValue(
        new NotFoundException(`Budget category ${foreignCategoryId} not found`),
      );
      family.visibleUserIds.mockResolvedValue([userAId, 2]);
      repo.findByUser.mockResolvedValue([
        buildBudget({
          id: foreignBudgetId,
          user: { ...budgetUser, id: 2 },
          categories: [sharedCategory],
        }),
      ]);
      return sharedCategory;
    };

    const withCard = (card: Record<string, unknown> | null) => {
      const manager = {
        findOne: jest.fn().mockResolvedValue(card),
        create: jest.fn((_entity, data) => ({ ...data })),
        save: jest.fn(async (_entity, value) => value),
      };
      const dataSource = (service as unknown as { dataSource: { transaction: jest.Mock } })
        .dataSource;
      dataSource.transaction = jest.fn(async (callback: Function) =>
        callback(manager),
      );
      return { manager, dataSource };
    };

    it('updateBudgetCategory: a member contribution leaves their account', async () => {
      prepareSharedCategory();
      const card = { id: 7, name: 'Cuenta', type: 'debit', balance: 500 };
      const { manager } = withCard(card);

      await service.updateBudgetCategory(userAId, {
        id: foreignCategoryId,
        manualSpent: 40,
        cardId: 7,
      });

      // 500 of available money minus the 40 that went into the shared budget.
      expect(manager.save).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ id: 7, balance: 460 }),
      );
      expect(manager.create).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          amount: -40,
          budgetCategoryId: foreignCategoryId,
          cardId: 7,
          isShared: true,
        }),
      );
      // The creator's manual baseline is never rewritten by a member.
      expect(repo.contributeToBudgetCategory).not.toHaveBeenCalled();
      expect(repo.updateBudgetCategory).not.toHaveBeenCalled();
      expect(repo.recalculateBudgetTotals).toHaveBeenCalledWith(
        foreignBudgetId,
        [userAId, 2],
      );
    });

    it('updateBudgetCategory: a member contribution without an account is refused', async () => {
      prepareSharedCategory();
      const { dataSource } = withCard({ id: 7, type: 'debit', balance: 500 });

      await expect(
        service.updateBudgetCategory(userAId, {
          id: foreignCategoryId,
          manualSpent: 40,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('updateBudgetCategory: a member contribution keeps the member currency', async () => {
      prepareSharedCategory();
      const card = { id: 7, type: 'debit', balance: 50000 };
      const { manager } = withCard(card);

      await service.updateBudgetCategory(userAId, {
        id: foreignCategoryId,
        manualSpent: 40000,
        cardId: 7,
      });

      // No conversion at write time: the family read converts the row with
      // the member's rate, so the amount stays as the member paid it.
      expect(manager.create).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ amount: -40000 }),
      );
      expect(repo.contributeToBudgetCategory).not.toHaveBeenCalled();
    });

    it('updateBudgetCategory: a shared contribution the account cannot cover is refused', async () => {
      prepareSharedCategory();
      const { manager } = withCard({ id: 7, type: 'debit', balance: 10 });

      await expect(
        service.updateBudgetCategory(userAId, {
          id: foreignCategoryId,
          manualSpent: 40,
          cardId: 7,
        }),
      ).rejects.toThrow('The selected account cannot cover this amount.');

      expect(manager.save).not.toHaveBeenCalled();
    });

    it('getCategoryContributions: a member lists their own rows of a shared category', async () => {
      prepareSharedCategory();
      family.groupMemberIds.mockResolvedValue([userAId, 2]);
      const rows = [
        {
          id: 9,
          date: new Date('2026-12-10'),
          description: 'Aportación a Viaje',
          category: 'Transport',
          amount: -50,
          cardId: 7,
          isSavingsDeposit: true,
        },
      ];
      repo.findContributions.mockResolvedValue(rows);

      await expect(
        service.getCategoryContributions(userAId, foreignCategoryId),
      ).resolves.toEqual(rows);
      expect(repo.findContributions).toHaveBeenCalledWith(
        foreignCategoryId,
        userAId,
      );
    });

    it('getCategoryContributions: an unreachable category answers 404', async () => {
      repo.findByUser.mockResolvedValue([]);
      family.groupMemberIds.mockResolvedValue([userAId]);

      await expect(
        service.getCategoryContributions(userAId, 999),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.findContributions).not.toHaveBeenCalled();
    });

    it('getBudgetCategory: rebuilds spent from the ledger on a direct read', async () => {
      const category = buildCategory({
        id: 11,
        name: 'Food',
        allocated: 300,
        manualSpent: 100,
        budget: { ...categoryBudget, id: 9, type: 'spending' },
      });
      repo.getBudgetCategory.mockResolvedValue(category);
      repo.sumExpenseAmountsByBudget.mockResolvedValue([
        { budgetId: 9, category: 'food', userId: userAId, total: 40 },
      ]);

      const result = await service.getBudgetCategory(11, userAId);

      // A contribution edited elsewhere changes this total without a write
      // to the cached column, so the read rebuilds it.
      expect(result.manualSpent).toBe(100);
      expect(result.transactionSpent).toBe(40);
      expect(result.spent).toBe(140);
    });

    it('updateBudgetCategory: a member cannot rename or reallocate a shared category', async () => {
      const sharedCategory = buildCategory({ id: foreignCategoryId });
      repo.getBudgetCategory.mockRejectedValue(
        new NotFoundException(`Budget category ${foreignCategoryId} not found`),
      );
      family.visibleUserIds.mockResolvedValue([userAId, 2]);
      repo.findByUser.mockResolvedValue([
        buildBudget({
          id: foreignBudgetId,
          user: { ...budgetUser, id: 2 },
          categories: [sharedCategory],
        }),
      ]);

      await expect(
        service.updateBudgetCategory(userAId, {
          id: foreignCategoryId,
          name: 'Hijacked',
          allocated: 1,
          manualSpent: 0,
        }),
      ).rejects.toThrow(ForbiddenException);

      expect(repo.contributeToBudgetCategory).not.toHaveBeenCalled();
    });
    it('createBudgetCategory: appending to a foreign budget is rejected', async () => {
      repo.findById.mockRejectedValue(
        new NotFoundException(`Budget ${foreignBudgetId} not found`),
      );
      repo.findCategotyQuery.mockResolvedValue([]);

      await expect(
        service.createBudgetCategory({
          userId: userAId,
          budgetId: foreignBudgetId,
          dto: {
            name: 'Smuggled',
            allocated: 1000,
            spent: 0,
          } as any,
        }),
      ).rejects.toThrow(NotFoundException);

      expect(repo.createBudgetCategory).not.toHaveBeenCalled();
    });

    it('createBudgetCategory: a shared budget owned by another member answers 403', async () => {
      repo.findById.mockRejectedValue(
        new NotFoundException(`Budget ${foreignBudgetId} not found`),
      );
      family.visibleUserIds.mockResolvedValue([userAId, 2]);
      repo.findByUser.mockResolvedValue([
        buildBudget({ id: foreignBudgetId, user: { ...budgetUser, id: 2 } }),
      ]);

      await expect(
        service.createBudgetCategory({
          userId: userAId,
          budgetId: foreignBudgetId,
          dto: { name: 'Smuggled', allocated: 1000, spent: 0 } as any,
        }),
      ).rejects.toThrow(ForbiddenException);

      expect(repo.createBudgetCategory).not.toHaveBeenCalled();
    });

    it('createBudgetCategory: duplicate-name lookup is scoped via budget.user (NOT a flat user filter)', async () => {
      // Eager user/budget ownership check passes (the user owns the budget).
      userRepo.findById.mockResolvedValue({
        ...mockUser,
        budgets: [buildBudget({ id: 1, user: { id: userAId, ...budgetUser } })],
      });
      // Repo returns no duplicate; the create call should proceed normally.
      repo.findCategotyQuery.mockResolvedValue([]);
      repo.createBudgetCategory.mockResolvedValue(buildCategory());

      await service.createBudgetCategory({
        userId: userAId,
        budgetId: 1,
        dto: {
          name: 'Rent',
          allocated: 500,
          spent: 0,
          budgetId: 1,
        } as any,
      });

      expect(repo.findCategotyQuery).toHaveBeenCalledTimes(1);
      const whereArg = (repo.findCategotyQuery.mock.calls[0] as any[])[0].where;
      expect(whereArg).not.toHaveProperty('user');
      expect(whereArg).toHaveProperty('budget');
      expect(whereArg.budget).toMatchObject({
        id: 1,
        user: { id: userAId },
      });
    });

    it('findCategories: where clause is scoped via budget.user (NOT a flat user filter)', async () => {
      userRepo.findById.mockResolvedValue({
        ...mockUser,
        budgets: [buildBudget({ id: 1, user: { id: userAId, ...budgetUser } })],
      });
      repo.findCategotyQuery.mockResolvedValue([]);

      await service.findCategories({
        userId: userAId,
        budgetId: 1,
        name: 'Freelance',
      });

      expect(repo.findCategotyQuery).toHaveBeenCalledTimes(1);
      const whereArg = (repo.findCategotyQuery.mock.calls[0] as any[])[0].where;
      expect(whereArg).not.toHaveProperty('user');
      expect(whereArg).toMatchObject({
        budget: { user: { id: userAId }, id: 1 },
        name: 'Freelance',
      });
    });

    it('findCategories: omitting budgetId still scopes via budget.user (cross-user filter is honoured)', async () => {
      userRepo.findById.mockResolvedValue(mockUser);
      repo.findCategotyQuery.mockResolvedValue([]);

      await service.findCategories({
        userId: userAId,
      });

      expect(repo.findCategotyQuery).toHaveBeenCalledTimes(1);
      const whereArg = (repo.findCategotyQuery.mock.calls[0] as any[])[0].where;
      expect(whereArg).not.toHaveProperty('user');
      expect(whereArg).toMatchObject({
        budget: { user: { id: userAId } },
      });
      // No `id` should be present on the `budget` clause when the caller
      // omitted budgetId.
      expect(whereArg.budget).not.toHaveProperty('id');
    });

    it('findCategories: filtering by a foreign budgetId is rejected', async () => {
      await expect(
        service.findCategories({
          userId: userAId,
          budgetId: foreignBudgetId,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('createBudgetCategory: translates DB-level unique violation (race path) to BadRequestException', async () => {
      userRepo.findById.mockResolvedValue({
        ...mockUser,
        budgets: [buildBudget({ id: 1, user: { id: userAId, ...budgetUser } })],
      });
      repo.findCategotyQuery.mockResolvedValue([]);

      const driverErr: any = new Error(
        `duplicate key value violates unique constraint "${BUDGET_CATEGORY_UNIQUE_CONSTRAINT_NAME}"`,
      );
      driverErr.code = '23505';
      driverErr.constraint = BUDGET_CATEGORY_UNIQUE_CONSTRAINT_NAME;
      const dbError = new QueryFailedError(
        'INSERT INTO "bg_public"."budget_categories" (...) VALUES (...)',
        [],
        driverErr,
      );
      (dbError as any).code = '23505';
      (dbError as any).constraint = BUDGET_CATEGORY_UNIQUE_CONSTRAINT_NAME;
      repo.createBudgetCategory.mockRejectedValue(dbError);

      const err = await service
        .createBudgetCategory({
          userId: userAId,
          budgetId: 1,
          dto: {
            name: 'Rent',
            allocated: 500,
            spent: 0,
            budgetId: 1,
          } as any,
        })
        .catch((e) => e);

      expect(err).toBeInstanceOf(BadRequestException);
      expect((err as Error).message).toMatch(/already exists for this budget/);
    });

    it('createBudgetCategory: rethrows non-unique-violation QueryFailedError untouched', async () => {
      userRepo.findById.mockResolvedValue({
        ...mockUser,
        budgets: [buildBudget({ id: 1, user: { id: userAId, ...budgetUser } })],
      });
      repo.findCategotyQuery.mockResolvedValue([]);

      const fkErr: any = new Error('foreign key violation');
      fkErr.code = '23503';
      fkErr.constraint = 'FK_some_other';
      const otherDbError = new QueryFailedError('INSERT ...', [], fkErr);
      (otherDbError as any).code = '23503';
      (otherDbError as any).constraint = 'FK_some_other';
      repo.createBudgetCategory.mockRejectedValue(otherDbError);

      await expect(
        service.createBudgetCategory({
          userId: userAId,
          budgetId: 1,
          dto: {
            name: 'Rent',
            allocated: 500,
            spent: 0,
            budgetId: 1,
          } as any,
        }),
      ).rejects.toThrow(QueryFailedError);
    });

    it('createBudgetCategory: race-translator matches the canonical constraint name constant', async () => {
      expect(BUDGET_CATEGORY_UNIQUE_CONSTRAINT_NAME).toBe(
        'UQ_budget_categories_budgetId_name',
      );
    });

    // Spec-gap guard (added in v1.4.x): the post-create recalc hook was
    // wired up because parent totals silently drifted otherwise. This
    // test pins the wiring via mock expectations — without it, a future
    // refactor could drop the recalc without breaking any spec, and the
    // parent-drift bug would re-emerge invisibly.
    it('createBudgetCategory: recalculates parent budget totalSpent after insert', async () => {
      userRepo.findById.mockResolvedValue({
        ...mockUser,
        budgets: [buildBudget({ id: 1, user: { id: userAId, ...budgetUser } })],
      });
      // findById is called TWICE in createBudgetCategory: once for the
      // initial budget-existence check (must succeed), once from inside
      // recalculateBudgetTotalSpent (the post-create read). Both calls
      // use identical args, so a positional expectation (times + last)
      // is required to lock both fire — not just the existence check.
      // buildBudget inherits mockCategoryShape.spent: 250 if its
      // categories are not overridden — do that explicitly so the sum
      // matches the asserted value below.
      repo.findById.mockResolvedValue(
        buildBudget({ id: 1, categories: [buildCategory(newCategoryShape)] }),
      );
      repo.findCategotyQuery.mockResolvedValue([]);
      repo.createBudgetCategory.mockResolvedValue(
        buildCategory({
          ...newCategoryShape,
          budget: { ...categoryBudget, id: 1 },
        }),
      );
      repo.updateBudget.mockResolvedValue({} as any);

      await service.createBudgetCategory({
        userId: userAId,
        budgetId: 1,
        dto: {
          name: 'NewCategory',
          allocated: 100,
          spent: 30,
          budgetId: 1,
        } as any,
      });

      expect(repo.createBudgetCategory).toHaveBeenCalledTimes(1);
      // The post-create recalc hook MUST fire (regression guard). Both
      // expected: existence check + recalc. Verifying `times(2)` AND
      // `lastCalledWith` ensures the recalc specifically fired — a
      // single-arg assertion would pass with only the existence check.
      expect(repo.findById).toHaveBeenCalledTimes(2);
      expect(repo.findById).toHaveBeenLastCalledWith(1, userAId);
      expect(repo.updateBudget).toHaveBeenCalledTimes(1);
      // Capture the recalc write's argument shape — locks the wiring
      // beyond "a write happened" and verifies the actual sum.
      const updatedBudget = repo.updateBudget.mock.calls[0][0];
      expect(updatedBudget.totalSpent).toBe(30); // sum of new category.spent
      expect(updatedBudget.id).toBe(1);
    });

    // Symmetric spec-gap guard for the post-delete recalc hook. Mirrors
    // the create-side tightening: positional assertions on the new
    // wires + captured arg-shape on the recalc write.
    it('deleteBudgetCategory: recalculates parent budget totalSpent after delete (when category belongs to user)', async () => {
      const categoryToDelete = buildCategory({
        id: 17,
        name: 'Medical',
        spent: 50,
        allocated: 100,
        budget: { ...categoryBudget, id: 1 },
      });
      userRepo.findById.mockResolvedValue({
        ...mockUser,
        budgets: [buildBudget({ id: 1, user: { id: userAId, ...budgetUser } })],
      });
      // getBudgetCategory must resolve to a category so the lookup
      // captures budgetId; otherwise the recalc-skip path triggers and
      // we'd be testing the wrong branch.
      repo.getBudgetCategory.mockResolvedValue(categoryToDelete);
      repo.deleteBudgetCategory.mockResolvedValue(undefined);
      // Post-delete recalc reads the (now-empty-of-17) budget + writes it.
      // categories: [] is EXPLICIT — without the override, mockBudgetShape
      // injects one entry with spent: 250 which would mask a
      // "sum-after-delete didn't fire" regression as a non-zero-but-wrong total.
      repo.findById.mockResolvedValue(buildBudget({ id: 1, categories: [] }));
      repo.updateBudget.mockResolvedValue({} as any);

      const result = await service.deleteBudgetCategory(userAId, 17);

      expect(result).toEqual({ message: 'Category deleted successfully' });
      expect(repo.getBudgetCategory).toHaveBeenCalledTimes(1);
      expect(repo.getBudgetCategory).toHaveBeenCalledWith(17, userAId);
      expect(repo.deleteBudgetCategory).toHaveBeenCalledTimes(1);
      expect(repo.deleteBudgetCategory).toHaveBeenCalledWith(17);
      // Recalc hook fired exactly once with the right (budgetId, userId).
      expect(repo.findById).toHaveBeenCalledTimes(1);
      expect(repo.findById).toHaveBeenCalledWith(1, userAId);
      expect(repo.updateBudget).toHaveBeenCalledTimes(1);
      // Capture the recalc write's argument shape — locks the wiring
      // beyond "a write happened" and verifies the sum is reset.
      const updatedBudget = repo.updateBudget.mock.calls[0][0];
      expect(updatedBudget.totalSpent).toBe(0); // categories[] after delete
      expect(updatedBudget.id).toBe(1);
    });

    it('createBudgetCategory: rethrows non-QueryFailedError untouched', async () => {
      userRepo.findById.mockResolvedValue({
        ...mockUser,
        budgets: [buildBudget({ id: 1, user: { id: userAId, ...budgetUser } })],
      });
      repo.findCategotyQuery.mockResolvedValue([]);
      repo.createBudgetCategory.mockRejectedValue(
        new Error('connection reset'),
      );

      await expect(
        service.createBudgetCategory({
          userId: userAId,
          budgetId: 1,
          dto: {
            name: 'Rent',
            allocated: 500,
            spent: 0,
            budgetId: 1,
          } as any,
        }),
      ).rejects.toThrow('connection reset');
    });
  });

  describe('overlapping spending budgets (D2.2)', () => {
    it('creates a spending budget that overlaps another one', async () => {
      // D2.2 freezes attribution in transactions, so overlapping spending
      // budgets no longer double-count and must not be rejected.
      userRepo.findById.mockResolvedValue({ ...mockUser, budgets: [] });
      repo.createBudget.mockResolvedValue(buildBudget());

      await service.createBudget(1, {
        name: 'Overlapping',
        period: 'Monthly',
        startDate: new Date('2026-06-15'),
        endDate: new Date('2026-07-15'),
        totalAllocated: 100,
        categories: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      expect(repo.createBudget).toHaveBeenCalledTimes(1);
    });

    it('moves a spending budget onto another window without blocking the edit', async () => {
      const existing = buildBudget({ id: 1 });
      repo.findById.mockResolvedValue(existing);
      userRepo.findById.mockResolvedValue({
        ...mockUser,
        budgets: [existing],
      });
      repo.updateBudget.mockResolvedValue(existing);

      await service.updateBudget(1, {
        id: 1,
        startDate: new Date('2026-06-10'),
        endDate: new Date('2026-06-20'),
      });

      expect(repo.updateBudget).toHaveBeenCalledTimes(1);
    });

    it('links unlinked expenses matching the old name before renaming a spending category', async () => {
      const category = buildCategory({ id: 7, name: 'Transportation' });
      category.budget = buildBudget({ id: 1, type: 'spending' }) as never;
      repo.getBudgetCategory.mockResolvedValue(category);
      repo.updateBudgetCategory.mockResolvedValue({
        ...category,
        name: 'Transporte',
      });
      repo.linkUnlinkedTransactionsToCategory.mockResolvedValue(2);

      await service.updateBudgetCategory(1, {
        id: 7,
        name: 'Transporte',
        allocated: 100,
        spent: 0,
      });

      expect(repo.linkUnlinkedTransactionsToCategory).toHaveBeenCalledWith(
        1,
        1,
        'Transportation',
        7,
      );
    });
  });

  describe('historical reconciliation', () => {
    const unlinkedRow = {
      id: 279,
      date: '2026-10-21',
      description: 'cumple1',
      category: 'Gifts',
      amount: '-43.25',
      budgetId: 21,
      budgetName: 'Servicios',
      categoryId: 49,
      categoryName: 'Utilities',
    };

    it('returns one item per unlinked expense with the winning budget candidates', async () => {
      repo.findReconciliationRows.mockResolvedValue([
        unlinkedRow,
        // A row whose text already matches a category is attributed by the
        // legacy fallback, so it must not ask the user for a decision.
        {
          ...unlinkedRow,
          id: 280,
          category: 'Utilities',
        },
      ]);

      const result = await service.getReconciliation(1);

      expect(result.total).toBe(1);
      expect(result.items[0]).toEqual({
        id: 279,
        date: '2026-10-21',
        description: 'cumple1',
        category: 'Gifts',
        amount: -43.25,
        budgetId: 21,
        budgetName: 'Servicios',
        candidates: [{ id: 49, name: 'Utilities' }],
      });
    });

    it('assigns an expense to a category of its winning budget', async () => {
      repo.findReconciliationRows.mockResolvedValue([unlinkedRow]);
      repo.setTransactionBudgetCategory.mockResolvedValue(true);

      const result = await service.reconcileExpense(1, 279, 49);

      expect(repo.setTransactionBudgetCategory).toHaveBeenCalledWith(
        1,
        279,
        49,
      );
      expect(result).toEqual({ id: 279, budgetCategoryId: 49 });
    });

    it('rejects a category that is not a candidate of that budget', async () => {
      repo.findReconciliationRows.mockResolvedValue([unlinkedRow]);

      await expect(
        service.reconcileExpense(1, 279, 999),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repo.setTransactionBudgetCategory).not.toHaveBeenCalled();
    });

    it('rejects an expense that is no longer unlinked', async () => {
      repo.findReconciliationRows.mockResolvedValue([]);

      await expect(service.reconcileExpense(1, 279, 49)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(repo.setTransactionBudgetCategory).not.toHaveBeenCalled();
    });

    /**
     * Cross-user isolation. The fake repository mirrors the production
     * WHERE scoping: each user only sees their own pending rows. A regression
     * that drops `userId` from either call surfaces as a leak here.
     */
    describe('cross-user isolation', () => {
      const userAId = 1;
      const userBId = 2;
      const userBRow = {
        id: 901,
        date: '2026-11-02',
        description: 'B expense',
        category: 'Other',
        amount: '-12.00',
        budgetId: 77,
        budgetName: 'B Budget',
        categoryId: 88,
        categoryName: 'B Category',
      };

      const rowsByUser: Record<number, (typeof unlinkedRow)[]> = {
        [userAId]: [unlinkedRow],
        [userBId]: [userBRow],
      };
      const scopeRows = (userId: number, transactionId?: number) => {
        const rows = rowsByUser[userId] ?? [];
        return transactionId == null
          ? rows
          : rows.filter((row) => Number(row.id) === transactionId);
      };

      beforeEach(() => {
        repo.findReconciliationRows.mockImplementation(
          async (userId: number, transactionId?: number) =>
            scopeRows(userId, transactionId),
        );
        repo.setTransactionBudgetCategory.mockResolvedValue(true);
      });

      it('returns only the requesting user queue', async () => {
        const asUserA = await service.getReconciliation(userAId);
        const asUserB = await service.getReconciliation(userBId);

        expect(asUserA.items.map((item) => item.id)).toEqual([279]);
        expect(asUserB.items.map((item) => item.id)).toEqual([901]);
        expect(repo.findReconciliationRows).toHaveBeenNthCalledWith(1, userAId);
        expect(repo.findReconciliationRows).toHaveBeenNthCalledWith(2, userBId);
      });

      it('does not assign another user expense', async () => {
        await expect(
          service.reconcileExpense(userAId, userBRow.id, userBRow.categoryId),
        ).rejects.toBeInstanceOf(NotFoundException);

        expect(repo.setTransactionBudgetCategory).not.toHaveBeenCalled();
      });

      it('does not accept a category from another user budget', async () => {
        await expect(
          service.reconcileExpense(
            userAId,
            unlinkedRow.id,
            userBRow.categoryId,
          ),
        ).rejects.toBeInstanceOf(BadRequestException);

        expect(repo.setTransactionBudgetCategory).not.toHaveBeenCalled();
      });

      it('scopes the successful write to the authenticated user', async () => {
        await service.reconcileExpense(userAId, unlinkedRow.id, 49);

        expect(repo.setTransactionBudgetCategory).toHaveBeenCalledWith(
          userAId,
          unlinkedRow.id,
          49,
        );
      });
    });
  });

  describe('single-currency budget totals (D1)', () => {
    it('sums every category at face value under one account currency', async () => {
      const mixedBudget = buildBudget({
        id: 1,
        totalSpent: 0,
        totalAllocated: 0,
        categories: [
          buildCategory({
            id: 1,
            name: 'Food',
            spent: 50,
            allocated: 50,
          }),
          buildCategory({
            id: 2,
            name: 'Sweets',
            spent: 200000,
            allocated: 200000,
          }),
        ],
      });
      repo.findByUser.mockResolvedValue([mixedBudget]);
      userRepo.findById.mockResolvedValue({
        ...mockUser,
        budgets: [mixedBudget],
      });

      const result = await service.getBudgets(1);

      expect(result).toHaveLength(1);
      // No conversion is applied: totals are the plain sum of stored values.
      expect(result[0].totalSpent).toBe(200050);
      expect(result[0].totalAllocated).toBe(200050);
    });

    it('keeps values unchanged for a single-currency budget', async () => {
      const usdBudget = buildBudget({
        id: 1,
        categories: [
          buildCategory({
            id: 1,
            spent: 850,
            allocated: 550,
          }),
        ],
      });
      repo.findByUser.mockResolvedValue([usdBudget]);
      userRepo.findById.mockResolvedValue({
        ...mockUser,
        budgets: [usdBudget],
      });

      const result = await service.getBudgets(1);

      expect(result[0].totalSpent).toBe(850);
      expect(result[0].totalAllocated).toBe(550);
    });

    it('keeps category values unchanged and exposes no per-category currency', async () => {
      const copBudget = buildBudget({
        id: 1,
        categories: [
          buildCategory({
            id: 1,
            spent: 50,
            allocated: 50,
          }),
        ],
      });
      repo.findByUser.mockResolvedValue([copBudget]);
      userRepo.findById.mockResolvedValue({
        ...mockUser,
        budgets: [copBudget],
      });

      const result = await service.getBudgets(1);

      expect(result[0].totalSpent).toBe(50);
      expect(result[0].totalAllocated).toBe(50);
      // D1: the column is gone, so the API contract no longer leaks it.
      expect(result[0].categories?.[0]).not.toHaveProperty('currency');
    });

    it('recalculates category totals without conversion', async () => {
      const copCategory = buildCategory({
        id: 1,
        spent: 200000,
        allocated: 200000,
        budget: { ...categoryBudget, id: 1 },
      });
      const copBudget = buildBudget({
        id: 1,
        totalSpent: 0,
        totalAllocated: 0,
        categories: [copCategory],
      });

      // updateBudgetCategory happy-path mocks.
      repo.getBudgetCategory.mockResolvedValue(copCategory);
      userRepo.findById.mockResolvedValue(mockUser);
      repo.updateBudgetCategory.mockResolvedValue(copCategory);
      // Recalc reads the (now-COP) budget + writes the coerced totals.
      repo.findById.mockResolvedValue(copBudget);

      await service.updateBudgetCategory(1, {
        id: 1,
        name: 'Sweets',
        allocated: 200000,
        spent: 200000,
      } as any);

      expect(repo.updateBudget).toHaveBeenCalledTimes(1);
      const writtenBudget = repo.updateBudget.mock.calls[0][0];
      expect(writtenBudget.totalSpent).toBe(200000);
      expect(writtenBudget.totalAllocated).toBe(200000);
    });
  });
});
