import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Budget } from '@domain/dashboard/budget.entity';
import { BudgetCategory } from '@domain/dashboard/budget-category.entity';
import { Transaction } from '@domain/dashboard/transaction.entity';

export type ReconciliationRow = {
  id: number | string;
  date: string;
  description: string;
  category: string;
  amount: number | string;
  budgetId: number | string;
  budgetName: string;
  categoryId: number | string | null;
  categoryName: string | null;
};

@Injectable()
export class BudgetRepository {
  constructor(
    @InjectRepository(Budget)
    private readonly repo: Repository<Budget>,
    @InjectRepository(BudgetCategory)
    private readonly categoryRepo: Repository<BudgetCategory>,
    @InjectRepository(Transaction)
    private readonly transactionRepo: Repository<Transaction>,
  ) {}

  async countByUser(userId: number): Promise<number> {
    return this.repo.count({ where: { user: { id: userId } } });
  }

  async createBudget(budget: Omit<Budget, 'id'>): Promise<Budget> {
    const b = this.repo.create(budget);
    return this.repo.save(b);
  }

  async createBudgetCategory(
    category: Partial<BudgetCategory>,
  ): Promise<BudgetCategory> {
    const cat = this.categoryRepo.create(category);
    return this.categoryRepo.save(cat);
  }

  /**
   * Sum of expense transactions per budget and category, across every
   * budget owned by the user.
   *
   * Two disjoint sources, merged by `(budgetId, category)`:
   *
   * 1. **Linked rows** (D2.2, `budgetCategoryId` set): summed through the
   *    FK, so the attribution is frozen even if the category is renamed or
   *    the window edited later. Spending budgets only.
   * 2. **Legacy rows** (`budgetCategoryId IS NULL`): the pre-D2.2 window +
   *    case-insensitive name match, unchanged, so unlinked history keeps
   *    reading exactly as before.
   *
   * The legacy query excludes linked rows, so a transaction is never counted
   * twice even when its text still matches another category. The service
   * merges the result with each category's manual baseline.
   */
  async sumExpenseAmountsByBudget(
    userIds: number[],
  ): Promise<
    Array<{ budgetId: number; category: string; userId: number; total: number }>
  > {
    const linked = await this.transactionRepo
      .createQueryBuilder('t')
      .innerJoin(BudgetCategory, 'bc', 'bc.id = t."budgetCategoryId"')
      .innerJoin(Budget, 'b', 'b.id = bc."budgetId"')
      .select('b.id', 'budgetId')
      .addSelect('t."userId"', 'userId')
      .addSelect('LOWER(bc.name)', 'category')
      .addSelect('SUM(ABS(t.amount))', 'total')
      .where('t."userId" = ANY(:userIds)', { userIds })
      .andWhere('t.amount < 0')
      .andWhere("b.type = 'spending'")
      .groupBy('b.id')
      .addGroupBy('t."userId"')
      .addGroupBy('LOWER(bc.name)')
      .getRawMany<{
        budgetId: string;
        userId: string;
        category: string;
        total: string;
      }>();

    // Overlapping spending budgets are allowed since D2.2. An unlinked row
    // must still belong to exactly one of them, otherwise the legacy branch
    // would count it twice. `DISTINCT ON` picks the most specific budget:
    // narrowest window first (a monthly budget beats a yearly one), then the
    // most recent start, then the lowest id — deterministic regardless of
    // row order.
    const legacy = (await this.transactionRepo.query(
      `WITH attributed AS (
         SELECT DISTINCT ON (t."id", lower(t.category))
                t."id" AS transaction_id,
                t."userId" AS user_id,
                b."id" AS budget_id,
                lower(t.category) AS category,
                t.amount
           FROM "bg_public"."transactions" AS t
           JOIN "bg_public"."budgets" AS b
             ON b."userId" = t."userId"
            AND b."type" = 'spending'
            AND t."date" BETWEEN b."startDate" AND b."endDate"
          WHERE t."userId" = ANY($1)
            AND t."amount" < 0
            AND t."budgetCategoryId" IS NULL
          ORDER BY t."id", lower(t.category),
                   (b."endDate" - b."startDate") ASC,
                   b."startDate" DESC,
                   b."id" ASC
       )
       SELECT budget_id AS "budgetId",
              user_id AS "userId",
              category,
              SUM(ABS(amount)) AS total
         FROM attributed
        GROUP BY budget_id, user_id, category`,
      [userIds],
    )) as Array<{
      budgetId: string;
      userId: string;
      category: string;
      total: string;
    }>;

    const totals = new Map<
      string,
      { budgetId: number; category: string; userId: number; total: number }
    >();
    for (const row of [...linked, ...legacy]) {
      const budgetId = Number(row.budgetId);
      const userId = Number(row.userId) || 0;
      const category = (row.category ?? '').toLowerCase();
      const key = `${budgetId}|${category}|${userId}`;
      const current = totals.get(key);
      if (current) {
        current.total += Number(row.total) || 0;
      } else {
        totals.set(key, {
          budgetId,
          category,
          userId,
          total: Number(row.total) || 0,
        });
      }
    }

    return [...totals.values()];
  }

  /**
   * Sum of deposits linked to each savings category.
   *
   * Savings progress is layered like spending: the stored `manualSpent`
   * baseline plus the ledger rows frozen to the category. Deriving the
   * ledger half makes deleting, editing or re-adding a deposit transaction
   * move the goal on the next read, with no second write to forget.
   */
  async sumLinkedSavingsByCategory(
    userIds: number[],
  ): Promise<Array<{ categoryId: number; userId: number; total: number }>> {
    const rows = await this.transactionRepo
      .createQueryBuilder('t')
      .innerJoin(BudgetCategory, 'bc', 'bc.id = t."budgetCategoryId"')
      .innerJoin(Budget, 'b', 'b.id = bc."budgetId"')
      .select('bc.id', 'categoryId')
      .addSelect('t."userId"', 'userId')
      .addSelect('SUM(ABS(t.amount))', 'total')
      .where('t."userId" = ANY(:userIds)', { userIds })
      .andWhere('t.amount < 0')
      .andWhere("b.type = 'savings'")
      .groupBy('bc.id')
      .addGroupBy('t."userId"')
      .getRawMany<{ categoryId: string; userId: string; total: string }>();

    return rows.map((row) => ({
      categoryId: Number(row.categoryId),
      userId: Number(row.userId) || 0,
      total: Number(row.total) || 0,
    }));
  }

  async findByUser(userId: number): Promise<Budget[]> {
    return this.repo.find({
      where: { user: { id: userId } },
      relations: ['categories'],
    });
  }

  /**
   * The family view of budgets: the caller's plus the ones their relatives
   * chose to publish. The ids come from `FamilyScopeService`, so a member who
   * kept budgets private is simply not in this list.
   */
  async findByUsers(
    userIds: number[],
    sharedOnly = false,
  ): Promise<Budget[]> {
    return this.repo.find({
      where: {
        user: { id: In(userIds) },
        ...(sharedOnly ? { isShared: true } : {}),
      },
      // `user` is loaded for the label only, and the select limits it to the
      // name: the owner's password hash and refresh token must not reach the
      // family list response.
      relations: { categories: true, user: true },
      select: {
        id: true,
        name: true,
        period: true,
        startDate: true,
        endDate: true,
        type: true,
        goalKey: true,
        isShared: true,
        totalAllocated: true,
        totalSpent: true,
        createdAt: true,
        updatedAt: true,
        categories: true,
        user: { id: true, name: true, surname: true },
      },
    });
  }

  /**
   * Find a budget by id, scoped to the requesting user so we never leak
   * other users' budgets via numeric id guessing. Throws NotFoundException
   * if the id does not belong to the user — intentionally NOT 403 to avoid
   * leaking ownership existence (paper trail is the same as "not found").
   */
  async findById(id: number, userId: number): Promise<Budget> {
    const b = await this.repo.findOne({
      where: { id, user: { id: userId } },
      // `user` is deliberately NOT loaded: ownership is already enforced by
      // the where clause, and this result is returned verbatim by
      // `GET /budgets/:id`. Loading the relation serialized the owner's
      // bcrypt `password` hash and `refreshToken` in that response.
      relations: ['categories'],
    });
    if (!b) throw new NotFoundException(`Budget ${id} not found`);
    return b;
  }

  async findByBudgetId(
    budgetId: number,
    userId: number,
  ): Promise<BudgetCategory[]> {
    return this.categoryRepo.find({
      where: { budget: { id: budgetId, user: { id: userId } } },
    });
  }

  /**
   * Find a budget category by id, scoped to the requesting user through
   * the category → budget → user relation. NotFoundException on miss.
   */
  async getBudgetCategory(id: number, userId: number): Promise<BudgetCategory> {
    const c = await this.categoryRepo.findOne({
      where: { id, budget: { user: { id: userId } } },
      relations: ['budget'],
    });
    if (!c) throw new NotFoundException(`Budget category ${id} not found`);
    return c;
  }

  /**
   * The caller's own rows linked to one category, newest first. The budget
   * detail lists them so a contribution can be edited where it was made;
   * other members' rows are not returned because the money is not theirs to
   * change.
   */
  async findContributions(
    categoryId: number,
    userId: number,
  ): Promise<
    Array<{
      id: number;
      date: Date;
      description: string;
      category: string;
      amount: number;
      cardId: number | null;
      isSavingsDeposit: boolean;
    }>
  > {
    const rows = await this.transactionRepo.find({
      where: { budgetCategoryId: categoryId, user: { id: userId } },
      order: { date: 'DESC', id: 'DESC' },
      take: 50,
    });
    return rows.map((row) => ({
      id: row.id,
      date: row.date,
      description: row.description,
      category: row.category,
      amount: Number(row.amount),
      cardId: row.cardId ?? null,
      isSavingsDeposit: Boolean(row.isSavingsDeposit),
    }));
  }

  async findCategotyQuery(query: any): Promise<BudgetCategory[]> {
    return this.categoryRepo.find(query);
  }

  /**
   * Update a budget — defence in depth: pre-fetch with the userId filter
   * so a malicious caller cannot bypass `findById(..., userId)` upstream
   * and still reach this method with the row.
   */
  async updateBudget(budget: Partial<Budget>, userId: number): Promise<Budget> {
    if (budget.id != null) {
      const owned = await this.repo.findOne({
        where: { id: budget.id, user: { id: userId } },
      });
      if (!owned) {
        throw new NotFoundException(
          `Budget ${budget.id} not found or not owned by user`,
        );
      }
    }
    return this.repo.save(budget);
  }

  /**
   * Update a budget category — defence in depth: pre-fetch with the userId
   * filter through the category → budget → user relation chain. Throw
   * NotFoundException so service-level callers don't get to bypass the
   * ownership semantics by calling save() directly with a foreign id.
   */
  async updateBudgetCategory(
    category: Partial<BudgetCategory>,
    userId: number,
  ): Promise<BudgetCategory> {
    if (category.id != null) {
      const owned = await this.categoryRepo.findOne({
        where: { id: category.id, budget: { user: { id: userId } } },
      });
      if (!owned) {
        throw new NotFoundException(
          `Budget category ${category.id} not found or not owned by user`,
        );
      }
    }
    return this.categoryRepo.save(category);
  }

  /**
   * Adds an expense/saving to a category of a budget shared by one of the
   * visible accounts. Only the manual baseline is written: name and
   * allocation stay untouched, which is what keeps a non-owner from
   * restructuring someone else's budget through this path.
   */
  async contributeToBudgetCategory(
    id: number,
    visibleUserIds: number[],
    manualSpent: number,
  ): Promise<BudgetCategory> {
    const category = await this.categoryRepo.findOne({
      where: {
        id,
        budget: { user: { id: In(visibleUserIds) } },
      },
      relations: ['budget'],
    });
    if (!category) {
      throw new NotFoundException(
        `Budget category ${id} not found or not shared with user`,
      );
    }
    category.manualSpent = manualSpent;
    category.spent = manualSpent;
    category.updatedAt = new Date();
    return this.categoryRepo.save(category);
  }

  /**
   * Recomputes a shared budget's cached totals after a member contributes.
   * The category write already happened, so this is a best-effort sync for
   * consumers that read the budget row directly (e.g. exports); read paths
   * recompute the effective total from the categories anyway.
   */
  async recalculateBudgetTotals(
    budgetId: number,
    visibleUserIds: number[],
  ): Promise<void> {
    const budget = await this.repo.findOne({
      where: { id: budgetId, user: { id: In(visibleUserIds) } },
      relations: ['categories'],
    });
    if (!budget) return;
    const totalSpent = (budget.categories ?? []).reduce(
      (total, category) => total + Number(category.spent ?? 0),
      0,
    );
    const totalAllocated = (budget.categories ?? []).reduce(
      (total, category) => total + Number(category.allocated ?? 0),
      0,
    );
    budget.totalSpent = Number(totalSpent.toFixed(2));
    budget.totalAllocated = Number(totalAllocated.toFixed(2));
    await this.repo.save(budget);
  }

  /**
   * Delete a budget category by id — ownership is validated by the
   * service layer via `categoryRepo.getBudgetCategory(id, userId)` BEFORE
   * this method is invoked, so the repo only needs to operate on the
   * local `id` column.
   *
   * The previous signature was `deleteBudgetCategory(id, userId)` and
   * the body used `categoryRepo.delete({ id, budget: { user: { id } } })`.
   * That two-level nested relation criteria is NOT translated to a JOIN
   * by TypeORM's `Repository.delete()` — it tries to match a literal
   * `budget` column on `budget_categories`, which does not exist, so
   * the driver throws `QueryFailedError`. The custom
   * `EntityNotFoundExceptionFilter` catches `EntityNotFoundError` only;
   * `QueryFailedError` falls through to Nest's default filter and
   * surfaces as a 500. User-facing symptom: `DELETE /budgets/category/:id`
   * returned 500 even when the category legitimately belonged to the
   * caller. Fixed in v1.4.x by hoisting ownership validation into the
   * service (which uses `findOne` and DOES translate the nested WHERE
   * correctly via QueryBuilder).
   */
  async deleteBudgetCategory(id: number): Promise<void> {
    await this.categoryRepo.delete({ id });
  }

  /**
   * Historical reconciliation: unlinked expenses that fall inside at least
   * one spending-budget window. When windows overlap, the same deterministic
   * ranking used by the legacy attribution picks the winning budget
   * (narrowest window, then latest start, then lowest id), so the caller
   * gets one row per expense and a single, valid set of candidate
   * categories. Rows with a category name that already matches are still
   * returned; the service filters them out because they are already
   * attributed by the legacy fallback.
   */
  async findReconciliationRows(
    userId: number,
    transactionId?: number,
  ): Promise<ReconciliationRow[]> {
    return this.transactionRepo.query(
      `WITH ranked AS (
         SELECT t."id" AS transaction_id,
                to_char(t."date", 'YYYY-MM-DD') AS date,
                t."description" AS description,
                t."category" AS category,
                t."amount" AS amount,
                b."id" AS budget_id,
                b."name" AS budget_name,
                ROW_NUMBER() OVER (
                  PARTITION BY t."id"
                  ORDER BY (b."endDate" - b."startDate") ASC,
                           b."startDate" DESC,
                           b."id" ASC
                ) AS rn
           FROM "bg_public"."transactions" AS t
           JOIN "bg_public"."budgets" AS b
             ON b."userId" = t."userId"
            AND b."type" = 'spending'
            AND t."date" BETWEEN b."startDate" AND b."endDate"
          WHERE t."userId" = $1
            AND t."amount" < 0
            AND t."budgetCategoryId" IS NULL
            AND ($2::int IS NULL OR t."id" = $2)
       )
       SELECT r.transaction_id AS "id",
              r.date,
              r.description,
              r.category,
              r.amount,
              r.budget_id AS "budgetId",
              r.budget_name AS "budgetName",
              bc."id" AS "categoryId",
              bc."name" AS "categoryName"
         FROM ranked r
         LEFT JOIN "bg_public"."budget_categories" AS bc
           ON bc."budgetId" = r.budget_id
        WHERE r.rn = 1
        ORDER BY r.date DESC, r.transaction_id DESC, bc."name" ASC`,
      [userId, transactionId ?? null],
    );
  }

  /**
   * Freezes one reconciliation decision. The WHERE clause re-checks owner,
   * expense sign and "still unlinked" so a stale modal can never rewrite an
   * attribution that another request already made.
   */
  async setTransactionBudgetCategory(
    userId: number,
    transactionId: number,
    budgetCategoryId: number,
  ): Promise<boolean> {
    const result = await this.transactionRepo
      .createQueryBuilder()
      .update(Transaction)
      .set({
        budgetCategoryId,
        updatedAt: () => 'now()',
      })
      .where('"id" = :transactionId', { transactionId })
      .andWhere('"userId" = :userId', { userId })
      .andWhere('"amount" < 0')
      .andWhere('"budgetCategoryId" IS NULL')
      .execute();
    return (result.affected ?? 0) === 1;
  }

  /**
   * D2.2 assisted resolution — freeze the attribution of every still-unlinked
   * expense that matches `categoryName` inside the budget window. Called
   * before renaming a spending category so the historical rows keep counting
   * for it afterwards. Only negative amounts are linked: incomes never
   * consume a budget. Returns the number of rows linked.
   */
  async linkUnlinkedTransactionsToCategory(
    userId: number,
    budgetId: number,
    categoryName: string,
    categoryId: number,
  ): Promise<number> {
    const rows: Array<{ id: number }> = await this.transactionRepo.query(
      `UPDATE "bg_public"."transactions" AS t
          SET "budgetCategoryId" = $4
        WHERE t."userId" = $1
          AND t."amount" < 0
          AND t."budgetCategoryId" IS NULL
          AND lower(t.category) = lower($3)
          AND t."date" BETWEEN
              (SELECT b."startDate" FROM "bg_public"."budgets" AS b
                WHERE b."id" = $2 AND b."userId" = $1)
              AND
              (SELECT b."endDate" FROM "bg_public"."budgets" AS b
                WHERE b."id" = $2 AND b."userId" = $1)
        RETURNING t."id" AS id`,
      [userId, budgetId, categoryName, categoryId],
    );
    return rows.length;
  }

  /**
   * Delete a budget scoped to the user — same silent-on-miss semantics as
   * deleteBudgetCategory. The { id, user: { id: userId } } where-clause on
   * the Repository.delete() call scopes the delete to the owning user in a
   * single statement, so we never accidentally delete another user's budget.
   */
  async deleteBudget(id: number, userId: number): Promise<void> {
    await this.repo.delete({ id, user: { id: userId } });
  }
}
