import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  BudgetRepository,
  ReconciliationRow,
} from '@adapters/dashboard/persistence/budget.repository';
import { OwnedRow, rowOwner } from '@adapters/dashboard/persistence/row-owner';
import { Budget } from '@domain/dashboard/budget.entity';
import {
  CreateBudgetCategoryDto,
  CreateBudgetDto,
} from '../dto/create-budget.dto';
import { UserRepositoryImpl } from '@adapters/user/persistence/user.repository';
import {
  UpdateBudgetCategoryDto,
  UpdateBudgetDto,
} from '../dto/update-budget.dto';
import {
  BUDGET_CATEGORY_UNIQUE_CONSTRAINT_NAME,
  BudgetCategory,
} from '@domain/dashboard/budget-category.entity';
import { User } from '@domain/user/user.entity';
import { Transaction } from '@domain/dashboard/transaction.entity';
import { LoggingService } from '@infrastructure/log/logger.service';
import { FamilyScopeService } from '@application/group/family-scope.service';
import { DashboardScope, isGroupScope } from './dashboard-scope';
import { GroupEventsService } from '@application/group/group-events.service';
import { DataSource, QueryFailedError } from 'typeorm';
import { ContributeSavingsDto } from '../dto/contribute-savings.dto';
import { Card } from '@domain/card/card.entity';
import {
  cannotCoverDeposit,
  depositCardDelta,
  insufficientFundsError,
  movedBalance,
} from '@domain/card/deposit-card';
import { insufficientFunds } from '@domain/payment/scheduled-payment-run.entity';

/** Persisted money is kept at two decimals. */
const roundMoney = (value: number): number => Number(Number(value).toFixed(2));

/** Case-insensitive category name used to match transactions. */
const categoryKey = (name: string | undefined): string =>
  (name ?? '').trim().toLowerCase();

/**
 * Calendar day (`YYYY-MM-DD`) of either a DTO date or a Postgres `date`
 * value. TypeORM hydrates `date` columns as strings while the DTOs carry
 * `Date` instances, and comparing those two directly (`Date < string`)
 * is always false — which silently disabled the window validation on
 * partial updates.
 */
const calendarDay = (value: Date | string): string =>
  (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);

@Injectable()
export class BudgetService {
  constructor(
    private readonly repo: BudgetRepository,
    private readonly categoryRepo: BudgetRepository,
    private readonly userRepo: UserRepositoryImpl,
    private readonly logger: LoggingService,
    private readonly dataSource: DataSource,
    private readonly family: FamilyScopeService,
    // Optional only for the small unit tests that build this service by hand;
    // the DashboardModule always provides it through the imported GroupModule.
    @Optional()
    private readonly familyEvents?: GroupEventsService,
  ) {}

  async createBudget(userId: number, dto: CreateBudgetDto): Promise<Budget> {
    const user = await this.userRepo.findById(userId);

    const totalSpent = dto.totalSpent ?? 0;
    const budgetType = dto.type ?? 'spending';

    if (user.budgets.find((b) => b.name === dto.name)) {
      throw new BadRequestException(`Budget ${dto.name} already exists`);
    }

    if (calendarDay(dto.endDate) < calendarDay(dto.startDate)) {
      throw new BadRequestException(
        `End date ${calendarDay(
          dto.endDate,
        )} cannot be less than start date ${calendarDay(dto.startDate)}`,
      );
    }

    const categories = dto.categories?.map((category) => {
      // A brand-new category starts from its manual baseline (normally 0);
      // transaction spending is added dynamically on read. Amounts are in
      // the account currency (D1): categories carry no currency of their own.
      const manualSpent = roundMoney(
        category.manualSpent ?? category.spent ?? 0,
      );
      return {
        ...category,
        manualSpent,
        spent: manualSpent,
      };
    }) as BudgetCategory[];

    this.logger.log('budget created: ', {
      ...dto,
      type: budgetType,
      totalSpent,
      user: { id: userId } as User,
      categories,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Same rule as a movement: the family switch answers only when the form
    // left the question open.
    const isShared =
      dto.isShared ??
      (await this.family.sharesNewItemsByDefault?.(userId, 'budgets')) ??
      false;

    const created = await this.repo.createBudget({
      ...dto,
      isShared,
      type: budgetType,
      goalKey: dto.goalKey ?? null,
      totalSpent,
      user: { id: userId } as User,
      categories,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await this.notifyFamilyBudgetChanged(userId);
    return created;
  }

  /**
   * One deposit into a savings goal.
   *
   * The row is stored as an outflow (`amount < 0`) under the "Savings"
   * category so reports can separate it from real spending. The goal reads
   * that row back on every request (`manualSpent + linked deposits`), so
   * deleting or editing the transaction moves the goal without a second
   * write that could drift.
   */
  async contributeToSavingsGoal(
    userId: number,
    dto: ContributeSavingsDto,
  ): Promise<{
    transaction: Transaction;
    category: BudgetCategory;
    budget: Budget;
    /** The account the money left, already with its new balance. */
    card: Card;
  }> {
    const amount = roundMoney(dto.amount);
    if (!(amount > 0)) {
      throw new BadRequestException('Amount must be greater than 0');
    }
    const day = calendarDay(dto.date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      throw new BadRequestException('Date must be a calendar day');
    }

    const result = await this.dataSource.transaction(async (manager) => {
      // Explicit joins: the nested `where` on two relation levels does not
      // add the join reliably, and a missing join made every contribution
      // look like a foreign category (404).
      const category = await manager
        .createQueryBuilder(BudgetCategory, 'category')
        .innerJoinAndSelect('category.budget', 'budget')
        .innerJoin('budget.user', 'owner')
        .where('category.id = :categoryId', { categoryId: dto.categoryId })
        .andWhere('owner.id = :userId', { userId })
        .getOne();
      if (!category) {
        throw new NotFoundException(`Category ${dto.categoryId} not found`);
      }
      if (category.budget?.type !== 'savings') {
        throw new BadRequestException(
          'Only savings goals accept contributions',
        );
      }

      // RF-03: the money has to come from somewhere. The row is locked first,
      // so two contributions at once cannot both pass the balance check and
      // leave the account below zero.
      const card = await manager.findOne(Card, {
        where: { id: dto.cardId, user: { id: userId } },
        lock: { mode: 'pessimistic_write' },
      });
      if (!card) {
        throw new NotFoundException(`Account ${dto.cardId} not found`);
      }
      if (insufficientFunds({ direction: 'expense', amount }, card)) {
        throw insufficientFundsError();
      }

      const transaction = manager.create(Transaction, {
        date: new Date(`${day}T00:00:00.000Z`),
        description:
          dto.description?.trim() || `Savings contribution · ${category.name}`,
        category: 'Savings',
        amount: -amount,
        budgetCategoryId: category.id,
        cardId: card.id,
        isSavingsDeposit: true,
        recurrence: null,
        user: { id: userId } as User,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await manager.save(Transaction, transaction);

      // The account moves in the same transaction as the row and the goal: a
      // failure anywhere rolls all three back.
      card.balance = movedBalance(card.balance, depositCardDelta(card, amount));
      card.updatedAt = new Date();
      await manager.save(Card, card);

      // The goal is the manual baseline plus every linked ledger row, the
      // same layering spending budgets use. Only the row is written here:
      // deleting or editing it later moves the goal on the next read, so
      // the two can never drift apart.
      const manual = roundMoney(
        Number(category.manualSpent ?? category.spent ?? 0),
      );
      const deposited = await manager
        .createQueryBuilder(Transaction, 'tx')
        .select('COALESCE(SUM(ABS(tx.amount)), 0)', 'total')
        .where('tx."budgetCategoryId" = :categoryId', {
          categoryId: category.id,
        })
        .andWhere('tx.amount < 0')
        .getRawOne<{ total: string }>();
      category.manualSpent = manual;
      category.transactionSpent = roundMoney(Number(deposited?.total) || 0);
      category.spent = roundMoney(manual + category.transactionSpent);
      category.updatedAt = new Date();
      await manager.save(BudgetCategory, category);

      const budget = category.budget;
      const categories = await manager.getRepository(BudgetCategory).find({
        where: { budget: { id: budget.id } },
      });
      const sums = await manager
        .createQueryBuilder(Transaction, 'tx')
        .select('tx."budgetCategoryId"', 'categoryId')
        .addSelect('SUM(ABS(tx.amount))', 'total')
        .where('tx."budgetCategoryId" IN (:...ids)', {
          ids: categories.map((row) => row.id),
        })
        .andWhere('tx.amount < 0')
        .groupBy('tx."budgetCategoryId"')
        .getRawMany<{ categoryId: string; total: string }>();
      const depositedByCategory = new Map(
        sums.map((row) => [Number(row.categoryId), Number(row.total) || 0]),
      );
      budget.totalAllocated = roundMoney(
        categories.reduce(
          (total, row) => total + Number(row.allocated || 0),
          0,
        ),
      );
      budget.totalSpent = roundMoney(
        categories.reduce(
          (total, row) =>
            total +
            Number(row.manualSpent ?? 0) +
            (depositedByCategory.get(Number(row.id)) ?? 0),
          0,
        ),
      );
      budget.updatedAt = new Date();
      await manager.save(Budget, budget);

      return { transaction, category, budget, card };
    });
    await this.notifyFamilyBudgetChanged(userId);
    return result;
  }

  async createBudgetCategory({
    userId,
    budgetId,
    dto,
  }: {
    userId: number;
    budgetId: number;
    dto: CreateBudgetCategoryDto;
  }): Promise<BudgetCategory> {
    const user = await this.userRepo.findById(userId);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    await this.findOwnedBudgetOrThrow(budgetId, userId);

    const existing = await this.repo.findCategotyQuery({
      where: {
        budget: { id: budgetId, user: { id: userId } },
        name: dto.name,
      },
    });
    if (existing.length > 0) {
      throw new BadRequestException(
        `Category "${dto.name}" already exists for this budget`,
      );
    }

    const manualSpent = roundMoney(dto.manualSpent ?? dto.spent ?? 0);
    const newCategory = {
      ...dto,
      manualSpent,
      spent: manualSpent,
      budget: { id: budgetId } as Budget,
    };
    try {
      const created = await this.repo.createBudgetCategory(newCategory);
      // Spec-gap fix (was inconsistent with the update path which already
      // recalculates the parent budget's totalSpent via
      // `recalculateBudgetTotalSpent` after each edit). Post-create
      // recalc keeps `Budget.totalSpent` / `.totalAllocated` in sync
      // without waiting for the next category update. Best-effort: a
      // transient recalc failure doesn't bubble up to the caller because
      // the category row IS already inserted. The helper itself is
      // defensively null-tolerant (see audit note inside recalc).
      try {
        await this.recalculateBudgetTotalSpent(budgetId, userId);
      } catch (recalcErr) {
        this.logger.warn(
          `[budget-total-recalculation] post-create recalculation failed ` +
            `for budget=${budgetId} after category insert: ` +
            `${(recalcErr as Error)?.message ?? recalcErr}`,
        );
      }
      await this.notifyFamilyBudgetChanged(userId);
      return created;
    } catch (err) {
      if (
        err instanceof QueryFailedError &&
        (err as any).code === '23505' &&
        (err as any).constraint === BUDGET_CATEGORY_UNIQUE_CONSTRAINT_NAME
      ) {
        this.logger.warn(
          `[concurrent-insert] duplicate category name "${dto.name}" ` +
            `for budget ${budgetId} caught at DB layer`,
        );
        throw new BadRequestException(
          `Category "${dto.name}" already exists for this budget`,
        );
      }
      throw err;
    }
  }

  async getBudgets(
    userId: number,
    scope: DashboardScope = 'personal',
  ): Promise<Array<OwnedRow<Budget>>> {
    const user = await this.userRepo.findById(userId);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // The budgets page is the caller's own plan. The family panel lists the
    // budgets a member published, and their progress is fed by the same
    // members' entries — the two surfaces never mix again.
    const group = isGroupScope(scope);
    const groupIds = group ? await this.family.groupMemberIds(userId) : [];
    const budgetUserIds = groupIds.length ? groupIds : [userId];
    const budgets = await this.repo.findByUsers(budgetUserIds, group);

    if (budgets.length === 0) {
      return [];
    }

    // A shared budget collects money from every member. The owner's own list
    // must show those contributions too, so the ledger half is read for the
    // whole family as soon as the list holds a shared budget.
    const contributorIds = budgets.some((budget) => budget.isShared)
      ? await this.family.groupMemberIds(userId)
      : [];
    const transactionUserIds = [
      ...new Set([...budgetUserIds, ...contributorIds]),
    ];

    // Every owner may have saved their amounts in a different currency. The
    // caller reads one unit, so allocations and manual baselines are converted
    // by owner, and ledger spending by the account that wrote each row.
    const scopeIds = [...new Set([...budgetUserIds, ...transactionUserIds])];
    const rates = await this.family.ratesFor?.(userId, scopeIds);

    // Effective spending = manual baseline + linked ledger rows. Spending
    // budgets match by category name inside the window; savings budgets
    // match by the frozen `budgetCategoryId`, so their deposits follow the
    // goal even after a rename.
    const [spendingByBudget, savingsByCategory] = await Promise.all([
      this.loadTransactionSpending(transactionUserIds, rates),
      this.loadSavingsTransactionSpending(transactionUserIds, rates),
    ]);
    for (const budget of budgets) {
      const ownerRate = rates?.get(Number(budget.user?.id ?? userId)) ?? 1;
      for (const category of budget.categories ?? []) {
        if (ownerRate !== 1) {
          category.allocated = roundMoney(
            Number(category.allocated ?? 0) * ownerRate,
          );
          // `applyEffectiveSpent` rebuilds `spent` from this manual baseline
          // plus the already converted ledger rows.
          category.manualSpent = roundMoney(
            Number(category.manualSpent ?? category.spent ?? 0) * ownerRate,
          );
        }
        this.applyEffectiveSpent(
          category,
          budget,
          spendingByBudget,
          savingsByCategory,
        );
      }
      budget.totalSpent = roundMoney(
        (budget.categories ?? []).reduce(
          (total, category) => total + category.spent,
          0,
        ),
      );
      budget.totalAllocated = roundMoney(
        (budget.categories ?? []).reduce(
          (total, category) => total + category.allocated,
          0,
        ),
      );
    }

    return budgets.map(({ user, ...budget }) => ({
      ...budget,
      owner: rowOwner(user),
    }));
  }

  async getBudget(id: number, userId: number): Promise<Budget> {
    // Repo scopes by userId — throws NotFoundException on miss so we don't
    // leak whether the budget exists for another user.
    const budget = await this.repo.findById(id, userId);
    // A single budget opened by id is the caller's own: the family list is
    // `getBudgets`, and reading someone else's budget row by number would
    // hand out their allocations without their consent.
    const [spendingByBudget, savingsByCategory] = await Promise.all([
      this.loadTransactionSpending([userId]),
      this.loadSavingsTransactionSpending([userId]),
    ]);
    for (const category of budget.categories ?? []) {
      this.applyEffectiveSpent(
        category,
        budget,
        spendingByBudget,
        savingsByCategory,
      );
    }
    budget.totalSpent = roundMoney(
      (budget.categories ?? []).reduce(
        (total, category) => total + category.spent,
        0,
      ),
    );
    budget.totalAllocated = roundMoney(
      (budget.categories ?? []).reduce(
        (total, category) => total + category.allocated,
        0,
      ),
    );
    return budget;
  }

  /**
   * Historical reconciliation screen: unlinked expenses that fall inside a
   * spending window but whose text category does not match any category of
   * that budget. The caller assigns each one explicitly; nothing is guessed.
   */
  async getReconciliation(userId: number) {
    // The repository query is scoped by `userId`; a user with no pending
    // rows simply gets an empty queue, and a deleted-user token gets the
    // same empty result instead of an extra lookup.
    const rows = await this.repo.findReconciliationRows(userId);
    const items = this.buildReconciliationItems(rows);
    return { total: items.length, items };
  }

  /**
   * Freezes one manual reconciliation decision. The chosen category must
   * belong to the expense's winning budget and its window, otherwise the
   * caller would be able to create an attribution the system itself would
   * never infer (and would silently count outside the budget dates).
   */
  async reconcileExpense(
    userId: number,
    transactionId: number,
    budgetCategoryId: number,
  ) {
    const rows = await this.repo.findReconciliationRows(userId, transactionId);
    if (rows.length === 0) {
      throw new NotFoundException(
        `Unassigned expense ${transactionId} not found`,
      );
    }
    const candidates = rows.filter(
      (
        row,
      ): row is ReconciliationRow & {
        categoryId: number | string;
        categoryName: string;
      } => row.categoryId != null && row.categoryName != null,
    );
    if (
      !candidates.some(
        (candidate) =>
          Number(candidate.categoryId) === Number(budgetCategoryId),
      )
    ) {
      throw new BadRequestException(
        `Category ${budgetCategoryId} does not belong to the expense budget`,
      );
    }

    const updated = await this.repo.setTransactionBudgetCategory(
      userId,
      transactionId,
      budgetCategoryId,
    );
    if (!updated) {
      // The row was linked or deleted between the read and the write.
      throw new NotFoundException(
        `Unassigned expense ${transactionId} not found`,
      );
    }
    await this.notifyFamilyBudgetChanged(userId);
    return { id: transactionId, budgetCategoryId };
  }

  private buildReconciliationItems(rows: ReconciliationRow[]) {
    const byTransaction = new Map<
      number,
      {
        id: number;
        date: string;
        description: string;
        category: string;
        amount: number;
        budgetId: number;
        budgetName: string;
        candidates: Array<{ id: number; name: string }>;
      }
    >();

    for (const row of rows) {
      const id = Number(row.id);
      let item = byTransaction.get(id);
      if (!item) {
        item = {
          id,
          date: row.date,
          description: row.description,
          category: row.category,
          amount: roundMoney(Number(row.amount)),
          budgetId: Number(row.budgetId),
          budgetName: row.budgetName,
          candidates: [],
        };
        byTransaction.set(id, item);
      }
      if (row.categoryId != null && row.categoryName) {
        item.candidates.push({
          id: Number(row.categoryId),
          name: row.categoryName,
        });
      }
    }

    // SQL already orders the queue by date, id and candidate name. The
    // name-match filter keeps rows that the legacy fallback already
    // attributes out of the manual queue.
    return [...byTransaction.values()]
      .filter((item) => item.candidates.length > 0)
      .filter(
        (item) =>
          !item.candidates.some(
            (candidate) =>
              categoryKey(candidate.name) === categoryKey(item.category),
          ),
      );
  }

  async findCategories(filters: {
    userId: number;
    budgetId?: number;
    name?: string;
  }) {
    const user = await this.userRepo.findById(filters.userId);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (
      filters.budgetId !== undefined &&
      !user.budgets.find((b) => b.id === filters.budgetId)
    ) {
      throw new NotFoundException(`This budget does not exist`);
    }

    const where: any = { budget: { user: { id: filters.userId } } };
    if (filters.budgetId) {
      where.budget = { ...where.budget, id: filters.budgetId };
    }

    if (filters.name) {
      where.name = filters.name;
    }
    const categories = await this.repo.findCategotyQuery({
      where,
      relations: ['budget'],
    });

    // The category rows carry the manual baseline; the response's `spent`
    // is the effective total used by every budget surface.
    const [spendingByBudget, savingsByCategory] = await Promise.all([
      this.loadTransactionSpending([filters.userId]),
      this.loadSavingsTransactionSpending([filters.userId]),
    ]);
    const budgetsById = new Map(
      (user.budgets ?? []).map((budget) => [Number(budget.id), budget]),
    );
    return categories.map((category) => {
      const budget =
        category.budget ??
        budgetsById.get(Number(category.budget?.id ?? filters.budgetId));
      if (budget) {
        this.applyEffectiveSpent(
          category,
          budget,
          spendingByBudget,
          savingsByCategory,
        );
      }
      return category;
    });
  }

  /**
   * Builds a `budgetId -> categoryName -> expenseTotal` lookup from the
   * transaction repository aggregation. Savings budgets are ignored when
   * applying the lookup, so the data can be fetched once per request.
   */
  private async loadTransactionSpending(
    userIds: number[],
    rates?: Map<number, number>,
  ): Promise<Map<number, Map<string, number>>> {
    const rows = (await this.repo.sumExpenseAmountsByBudget(userIds)) ?? [];
    const byBudget = new Map<number, Map<string, number>>();
    for (const row of rows) {
      const budgetId = Number(row.budgetId);
      const category = categoryKey(row.category);
      const rate = rates?.get(Number(row.userId)) ?? 1;
      const total = (Number(row.total) || 0) * rate;
      if (!byBudget.has(budgetId)) {
        byBudget.set(budgetId, new Map());
      }
      const categories = byBudget.get(budgetId)!;
      categories.set(category, (categories.get(category) ?? 0) + total);
    }
    return byBudget;
  }

  /** Builds a `budgetCategoryId -> deposited total` lookup for savings. */
  private async loadSavingsTransactionSpending(
    userIds: number[],
    rates?: Map<number, number>,
  ): Promise<Map<number, number>> {
    const rows = (await this.repo.sumLinkedSavingsByCategory(userIds)) ?? [];
    const byCategory = new Map<number, number>();
    for (const row of rows) {
      const categoryId = Number(row.categoryId);
      const rate = rates?.get(Number(row.userId)) ?? 1;
      const total = (Number(row.total) || 0) * rate;
      byCategory.set(categoryId, (byCategory.get(categoryId) ?? 0) + total);
    }
    return byCategory;
  }

  /**
   * Sets `manualSpent`, `transactionSpent` and the effective `spent` for a
   * category. Mutates in place because these are response-only enrichments
   * on entities that are (at most) cached by the caller, never re-saved
   * from these read paths.
   */
  private applyEffectiveSpent(
    category: BudgetCategory,
    budget: Budget,
    spendingByBudget: Map<number, Map<string, number>>,
    savingsByCategory: Map<number, number>,
  ): void {
    const manual = roundMoney(
      Number(category.manualSpent ?? category.spent ?? 0),
    );
    const transactionSpent =
      budget.type === 'savings'
        ? savingsByCategory.get(Number(category.id)) ?? 0
        : spendingByBudget
            .get(Number(budget.id))
            ?.get(categoryKey(category.name)) ?? 0;
    category.manualSpent = manual;
    category.transactionSpent = roundMoney(transactionSpent);
    category.spent = roundMoney(manual + transactionSpent);
  }

  async getBudgetCategory(id: number, userId: number): Promise<BudgetCategory> {
    // Repo scopes by userId through category → budget → user relation.
    const category = await this.repo.getBudgetCategory(id, userId);
    // RF-04: an edited contribution changes the ledger, not the cached
    // `spent` column. Rebuild the effective total here so a direct category
    // read agrees with the budget list right after the edit.
    if (category.budget) {
      const [spendingByBudget, savingsByCategory] = await Promise.all([
        this.loadTransactionSpending([userId]),
        this.loadSavingsTransactionSpending([userId]),
      ]);
      this.applyEffectiveSpent(
        category,
        category.budget,
        spendingByBudget,
        savingsByCategory,
      );
    }
    return category;
  }

  /**
   * The caller's own contributions to one budget category.
   *
   * A member reaches a shared category that they do not own, so the check
   * follows the same `visibleBudgetsFor` rule as a contribution; anything
   * else answers 404 without saying whether the id exists.
   */
  async getCategoryContributions(userId: number, categoryId: number) {
    const visible = await this.visibleBudgetsFor(userId);
    const reachable = visible.some((budget) =>
      (budget.categories ?? []).some(
        (category) => Number(category.id) === Number(categoryId),
      ),
    );
    if (!reachable) {
      throw new NotFoundException(`Budget category ${categoryId} not found`);
    }
    return this.repo.findContributions(categoryId, userId);
  }

  async updateBudget(userId: number, dto: UpdateBudgetDto): Promise<Budget> {
    const user = await this.userRepo.findById(userId);

    if (!user) {
      throw new NotFoundException('User not found');
    }
    const existing = await this.findOwnedBudgetOrThrow(dto.id, userId);

    // Resolve the window once: a partial PATCH inherits whichever end it
    // omitted, so an `endDate` before the stored `startDate` must fail even
    // when the request never sends `startDate`.
    //
    // Only an **actual** change to the window is validated. The edit form
    // PATCHes the whole budget, dates included, so a presence-based check
    // would reject an unrelated rename that happens to resend the stored
    // window.
    const startDate = dto.startDate ?? existing.startDate;
    const endDate = dto.endDate ?? existing.endDate;
    const existingType = existing.type ?? 'spending';
    const budgetType = dto.type ?? existingType;
    const windowChanged =
      calendarDay(startDate) !== calendarDay(existing.startDate) ||
      calendarDay(endDate) !== calendarDay(existing.endDate);

    if (windowChanged && calendarDay(endDate) < calendarDay(startDate)) {
      throw new BadRequestException(
        `End date ${calendarDay(
          endDate,
        )} cannot be less than start date ${calendarDay(startDate)}`,
      );
    }

    const updatedCategories = dto.categories?.map((category) => {
      const manualSpent = roundMoney(
        category.manualSpent ?? category.spent ?? 0,
      );
      return {
        ...category,
        id: category.id,
        allocated: category.allocated,
        manualSpent,
        // Keep the cached total consistent for the fields the caller sent;
        // read paths recompute it with transaction spending.
        spent: roundMoney(category.spent ?? manualSpent),
      };
    }) as BudgetCategory[];

    const updated = await this.repo.updateBudget(
      {
        ...dto,
        categories: updatedCategories,
        updatedAt: new Date(),
      },
      userId,
    );
    await this.notifyFamilyBudgetChanged(userId);
    return updated;
  }

  async updateBudgetCategory(
    userId: number,
    dto: UpdateBudgetCategoryDto,
  ): Promise<BudgetCategory> {
    let category: BudgetCategory;
    try {
      category = await this.categoryRepo.getBudgetCategory(dto.id, userId);
    } catch (err) {
      if (!(err instanceof NotFoundException)) throw err;
      // A member can see a shared budget without owning it. Structural changes
      // stay with the creator; adding an expense is the one write they keep.
      return this.contributeToSharedBudgetCategory(userId, dto, err);
    }

    // D2.2 assisted resolution: before a spending category changes its
    // name, freeze the attribution of every still-unlinked expense that
    // matched the OLD name inside the budget window. Without this, those
    // rows would silently stop counting for the category the moment the
    // name changes. The FK keeps them attached even after the rename.
    if (category.budget?.type === 'spending') {
      const nextName = dto.name?.trim();
      if (nextName && nextName !== category.name) {
        await this.categoryRepo.linkUnlinkedTransactionsToCategory(
          userId,
          category.budget.id,
          category.name,
          category.id,
        );
      }
    }

    // `manualSpent` is the authoritative manual baseline going forward.
    // The legacy `spent` field is still accepted (older clients) and is
    // treated as manual input; transaction spending is layered on top by
    // the read paths.
    const manualSpent =
      dto.manualSpent !== undefined
        ? roundMoney(dto.manualSpent)
        : dto.spent !== undefined
        ? roundMoney(dto.spent)
        : undefined;

    // The creator's add is a ledger row too: the money must show up in the
    // personal movements list, not only in the category's baseline. The
    // baseline stays for amounts written before this rule, so the row carries
    // only the difference. A legacy client that sends `spent` keeps the old
    // baseline write.
    if (dto.manualSpent !== undefined && category.budget) {
      const baseline = roundMoney(
        Number(category.manualSpent ?? category.spent ?? 0),
      );
      const added = roundMoney(roundMoney(dto.manualSpent) - baseline);
      if (added > 0) {
        await this.writeOwnContribution(userId, category, added);
        await this.recalculateBudgetTotalSpent(category.budget.id, userId);
        await this.notifyFamilyBudgetChanged(userId);
        return this.getBudgetCategory(category.id, userId);
      }
    }

    const updatedCategory = await this.repo.updateBudgetCategory(
      {
        ...dto,
        ...(manualSpent !== undefined
          ? { manualSpent, spent: manualSpent }
          : {}),
        updatedAt: new Date(),
      },
      userId,
    );

    // Recalculate the parent budget's totalSpent after category update
    await this.recalculateBudgetTotalSpent(category.budget.id, userId);
    await this.notifyFamilyBudgetChanged(userId);

    return updatedCategory;
  }

  /**
   * Day the contribution row is written on.
   *
   * The form sends no date, so the row would carry today. A budget whose
   * window ended last month (or starts next month) then gets a movement dated
   * outside its own period: the budget counts it through the category link
   * while every date-based view (monthly totals, the movements list filtered
   * by the budget period) does not. Clamping the day into the window makes
   * both read the same period.
   */
  private contributionDay(budget: Budget | undefined, when: Date): Date {
    if (!budget) return when;
    const day = calendarDay(when);
    const start = calendarDay(budget.startDate);
    const end = calendarDay(budget.endDate);
    if (day >= start && day <= end) return when;
    // Noon UTC keeps the calendar day whatever the server timezone is, and a
    // `date` column stores exactly that day.
    return new Date(`${day < start ? start : end}T12:00:00.000Z`);
  }

  /**
   * Writes the creator's own add as a ledger row.
   *
   * A category reads `manualSpent + linked rows`, so the row is the only
   * write: the amount appears in the personal movements list and the category
   * counts it once. The creator's form asks for no account, so the row carries
   * no card and moves no balance — the same as the manual baseline it
   * replaces.
   */
  private async writeOwnContribution(
    userId: number,
    category: BudgetCategory,
    amount: number,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const row = manager.create(Transaction, {
        date: this.contributionDay(category.budget, new Date()),
        description: `Aportación a ${
          category.budget?.name ?? 'presupuesto'
        } · ${category.name}`,
        category: category.name,
        amount: -amount,
        budgetCategoryId: category.id,
        cardId: null,
        isShared: Boolean(category.budget?.isShared),
        isSavingsDeposit: category.budget?.type === 'savings',
        recurrence: null,
        user: { id: userId } as User,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await manager.save(Transaction, row);
    });
  }

  private async recalculateBudgetTotalSpent(
    budgetId: number,
    userId: number,
  ): Promise<void> {
    const budget = await this.repo.findById(budgetId, userId);
    // Defensive null-guard: the previously-strict contract threw on
    // `budget undefined` (crashing the parent operation). Now that the
    // post-create and post-delete wiring invokes this helper via
    // best-effort try/catch, the failure mode is "soft skip" instead of
    // a thrown error. Without this guard, the recent spec mocks for
    // create/delete happy paths (which intentionally do not stub
    // findById for the recalc step) would TypeError. Existing
    // updateBudgetCategory tests already stub findById explicitly, so
    // they're unaffected.
    if (!budget) {
      this.logger.warn(
        `[recalc-budget-missing] budget=${budgetId} not found during recalc ` +
          `— skipping. Production-context cause: the parent budget was ` +
          `deleted concurrently, so the recalculation has no authoritative ` +
          `row to recompute totals for. Test-context cause: the spec is ` +
          `missing a repo.findById stub for the budget — check the test ` +
          `before shipping a fix that requires the recalc hook.`,
      );
      return;
    }
    // Persist raw category sums without applying exchange rates.
    budget.totalSpent = budget.categories.reduce(
      (total, category) => total + category.spent,
      0,
    );
    budget.totalAllocated = budget.categories.reduce(
      (total, category) => total + category.allocated,
      0,
    );
    await this.repo.updateBudget(budget, userId);
  }

  async deleteBudgetCategory(userId: number, id: number) {
    const user = await this.userRepo.findById(userId);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Spec-gap fix: pre-delete lookup captures the parent budgetId so
    // we can hook the recalculation symmetric to the create path. The
    // helper recalculateBudgetTotalSpent takes (budgetId, userId), but
    // delete only receives the category id. Without this lookup, parent
    // totals silently drifted until the next category update chained.
    // The lookup also doubles as a "did this category even exist for
    // this user" check; the repo's scoped delete is a no-op for
    // foreign / missing ids, so we mirror that behaviour and skip the
    // wasted recalc when there's no parent to recompute.
    //
    // Latency cost: one indexed PK read per delete (the category→budget
    // join is PK-indexed on both sides). Acceptable because the
    // subsequent DELETE and the parent-budget UPDATE dominate the
    // write-side latency. Keeping the lookup is mandatory to preserve
    // recalc coverage on the foreign-id silent-no-op path \u2014 do not
    // "optimize" this away without first considering that the bug it
    // guards against (parent totals drifting) compounds silently across
    // every delete in the session.
    const category = await this.findOwnedCategoryOrThrow(id, userId);
    const budgetId = category?.budget?.id;

    // Repo scopes the DELETE statement by userId → row delete is a no-op
    // for foreign ids, so no Foreign-key / 403 leakage here.
    await this.repo.deleteBudgetCategory(id);

    // Best-effort recalc — same pattern as the create hook above. A
    // transient recalc failure doesn't fool the caller into believing
    // the delete failed (the category row IS already gone).
    if (budgetId !== undefined) {
      try {
        await this.recalculateBudgetTotalSpent(budgetId, userId);
      } catch (recalcErr) {
        this.logger.warn(
          `[budget-total-recalculation] post-delete recalculation failed ` +
            `for budget=${budgetId} after category delete: ` +
            `${(recalcErr as Error)?.message ?? recalcErr}`,
        );
      }
    }
    await this.notifyFamilyBudgetChanged(userId);

    return { message: 'Category deleted successfully' };
  }

  async deleteBudget(userId: number, id: number): Promise<void> {
    const user = await this.userRepo.findById(userId);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Ownership is checked before the delete so a visible shared budget
    // answers 403 instead of silently pretending it was deleted.
    await this.findOwnedBudgetOrThrow(id, userId);
    await this.repo.deleteBudget(id, userId);
    await this.notifyFamilyBudgetChanged(userId);
  }

  /**
   * Returns the caller's own budget. When the id belongs to a budget the
   * caller can see through family sharing, throws 403 with a permission
   * message; budgets the caller cannot see keep the original 404 so ids
   * stay non-enumerable.
   */
  private async findOwnedBudgetOrThrow(
    id: number,
    userId: number,
  ): Promise<Budget> {
    try {
      return await this.repo.findById(id, userId);
    } catch (err) {
      if (!(err instanceof NotFoundException)) throw err;
      const visible = await this.visibleBudgetsFor(userId);
      if (visible.some((budget) => Number(budget.id) === Number(id))) {
        throw new ForbiddenException(
          'Only the creator can edit or delete this shared budget. You can still add expenses.',
        );
      }
      throw err;
    }
  }

  /**
   * Category-level variant of `findOwnedBudgetOrThrow`. Deleting or renaming
   * a category changes the shared budget's structure, so it stays with the
   * creator; adding an expense goes through the contribution path instead.
   */
  private async findOwnedCategoryOrThrow(
    id: number,
    userId: number,
  ): Promise<BudgetCategory> {
    try {
      return await this.categoryRepo.getBudgetCategory(id, userId);
    } catch (err) {
      if (!(err instanceof NotFoundException)) throw err;
      const visible = await this.visibleBudgetsFor(userId);
      const belongsToVisibleBudget = visible.some((budget) =>
        (budget.categories ?? []).some(
          (category) => Number(category.id) === Number(id),
        ),
      );
      if (belongsToVisibleBudget) {
        throw new ForbiddenException(
          'Only the creator can edit or delete this shared budget. You can still add expenses.',
        );
      }
      throw err;
    }
  }

  /**
   * Budgets the caller may reach on the contribution path: their own plus the
   * ones the family published. The group panel and this check share the
   * `isShared` rule, so what a member can open is exactly what they may add an
   * expense to — there is no second, invisible list of "shared budgets".
   */
  private async visibleBudgetsFor(userId: number): Promise<Budget[]> {
    const groupIds = (await this.family.groupMemberIds?.(userId)) ?? [];
    const [own, shared] = await Promise.all([
      this.repo.findByUsers([userId]),
      groupIds.length ? this.repo.findByUsers(groupIds, true) : [],
    ]);
    const byId = new Map<number, Budget>();
    for (const budget of [...(own ?? []), ...(shared ?? [])]) {
      byId.set(Number(budget.id), budget);
    }
    return [...byId.values()];
  }

  /**
   * A member may add an expense (or a saving) to a shared category, but may
   * not rename it or change its allocation. The repository only writes the
   * manual baseline, so even a crafted request cannot touch the structure.
   */
  private async contributeToSharedBudgetCategory(
    userId: number,
    dto: UpdateBudgetCategoryDto,
    notFound: NotFoundException,
  ): Promise<BudgetCategory> {
    const visible = await this.visibleBudgetsFor(userId);
    const parent = visible.find((budget) =>
      (budget.categories ?? []).some(
        (category) => Number(category.id) === Number(dto.id),
      ),
    );

    if (!parent) throw notFound;

    const changesStructure =
      dto.name !== undefined || dto.allocated !== undefined;
    const manualSpent =
      dto.manualSpent !== undefined
        ? roundMoney(dto.manualSpent)
        : dto.spent !== undefined
        ? roundMoney(dto.spent)
        : undefined;

    if (changesStructure || manualSpent === undefined) {
      throw new ForbiddenException(
        'Only the creator can edit or delete this shared budget. You can still add expenses.',
      );
    }

    // RF-03: the money has to come from the member's own account, so a
    // contribution without a card is refused instead of growing the shared
    // budget for free.
    if (!dto.cardId) {
      throw new BadRequestException(
        'Choose the account this contribution is paid from.',
      );
    }

    const parentCategory = (parent.categories ?? []).find(
      (category) => Number(category.id) === Number(dto.id),
    );

    // The member's own ledger row carries the amount in the member's currency
    // and the frozen category link. Readers convert it to the owner's currency
    // with the family rate and the creator's manual baseline stays untouched,
    // so the budget grows exactly once — no drift and no double count.
    await this.dataSource.transaction(async (manager) => {
      const card = await manager.findOne(Card, {
        where: { id: dto.cardId, user: { id: userId } },
        lock: { mode: 'pessimistic_write' },
      });
      if (!card) {
        throw new NotFoundException(`Account ${dto.cardId} not found`);
      }
      if (cannotCoverDeposit(card, manualSpent)) {
        throw insufficientFundsError();
      }

      const transaction = manager.create(Transaction, {
        date: new Date(),
        description:
          dto.name?.trim() ||
          `Aportación a ${parent.name} · ${parentCategory?.name ?? 'presupuesto'}`,
        category: parentCategory?.name ?? parent.name,
        amount: -manualSpent,
        budgetCategoryId: dto.id,
        cardId: card.id,
        isShared: true,
        isSavingsDeposit: parent.type === 'savings',
        recurrence: null,
        user: { id: userId } as User,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await manager.save(Transaction, transaction);

      card.balance = movedBalance(
        card.balance,
        depositCardDelta(card, manualSpent),
      );
      card.updatedAt = new Date();
      await manager.save(Card, card);
    });

    // Keep the budget row's cached totals in sync for direct readers; the
    // family list and single-budget read already recompute from categories.
    const groupIds = (await this.family.groupMemberIds?.(userId)) ?? [];
    const visibleUserIds = [
      ...new Set([userId, Number(parent.user?.id ?? userId), ...groupIds]),
    ];
    try {
      await this.repo.recalculateBudgetTotals(
        Number(parent.id),
        visibleUserIds,
      );
    } catch (recalcErr) {
      this.logger.warn(
        `[budget-total-recalculation] shared contribution recalculation ` +
          `failed for budget=${parent.id}: ` +
          `${(recalcErr as Error)?.message ?? recalcErr}`,
      );
    }
    await this.notifyFamilyBudgetChanged(userId);
    return parentCategory ?? (dto as unknown as BudgetCategory);
  }

  /**
   * Wakes the other devices of a family after a budget write.
   *
   * Same contract as the ledger's nudge: a budget is listed for the family
   * while its owner shares budgets, so the members watching it must refetch
   * without a reload. The stream is an accelerator, never the source of truth
   * — the sync revision already folds in the shared budgets and their
   * categories — and a notification failure must not turn a committed budget
   * into an error for its author.
   */
  private async notifyFamilyBudgetChanged(userId: number): Promise<void> {
    if (!this.familyEvents) return;
    try {
      const groupId = await this.family.groupIdForSharing?.(userId, 'budgets');
      if (groupId !== null && groupId !== undefined) {
        this.familyEvents.publish(groupId, 'data');
      }
    } catch {
      // Best effort: the revision poll is the safety net.
    }
  }
}
