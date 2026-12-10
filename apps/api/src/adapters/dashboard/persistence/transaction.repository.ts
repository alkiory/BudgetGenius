import { Transaction } from '@domain/dashboard/transaction.entity';
import { TransactionExportFilters } from '@domain/dashboard/transaction-export-filters';
import { Budget } from '@domain/dashboard/budget.entity';
import { BudgetCategory } from '@domain/dashboard/budget-category.entity';
import { User } from '@domain/user/user.entity';
import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, LessThan, MoreThan, Repository } from 'typeorm';
import { Card } from '@domain/card/card.entity';
import {
  cannotCoverDeposit,
  depositCardDelta,
  insufficientFundsError,
  movedBalance,
  refundCardDelta,
} from '@domain/card/deposit-card';
import { TransactionEdit } from '@domain/dashboard/transaction-edit.entity';
import { rowOwner } from './row-owner';

/**
 * The fields an edit can change that a reader of the history cares about.
 * JSONB, so adding a field here needs no migration.
 */
const editSnapshot = (
  transaction: Transaction,
): Record<string, unknown> => ({
  amount: Number(transaction.amount),
  date:
    transaction.date instanceof Date
      ? transaction.date.toISOString().slice(0, 10)
      : String(transaction.date).slice(0, 10),
  description: transaction.description,
  category: transaction.category,
  budgetCategoryId: transaction.budgetCategoryId ?? null,
  cardId: transaction.cardId ?? null,
});

/**
 * The part of a row that moves an account: the card it came from and the
 * outflow stored with it. Rows without both are ordinary ledger lines.
 */
type AccountSide = { cardId: number | null; amount: number };

const EMPTY_ACCOUNT_SIDE: AccountSide = { cardId: null, amount: 0 };

const accountSide = (transaction: Transaction): AccountSide => {
  const amount = Number(transaction.amount);
  const cardId = transaction.cardId ?? null;
  // Only an outflow from a known account moves money; income and rows typed
  // without a card keep the balance untouched.
  return cardId != null && amount < 0 ? { cardId, amount } : EMPTY_ACCOUNT_SIDE;
};

/** One row of an imported spreadsheet, as the import service normalizes it. */
type ImportedRow = {
  date: Date;
  description: string;
  category: string;
  amount: number;
  recurrence: string | null;
};

/** One category an import carries, created with the rows it belongs to. */
type ImportedCategory = { name: string; value: number };

/**
 * Frozen identity of a spreadsheet row, stored with the transaction it
 * created.
 *
 * Edits rewrite `description`, `category` and `amount` in place, so a replay
 * that matched those live values saw an edited row as missing and inserted the
 * original next to it. This key is written once at insertion and never
 * updated, so a replay compares like with like.
 */
export const importRowKey = (row: {
  date: Date | string;
  description: string;
  category: string;
  amount: number;
  recurrence: string | null;
}): string =>
  JSON.stringify([
    typeof row.date === 'string'
      ? row.date.slice(0, 10)
      : row.date.toISOString().slice(0, 10),
    row.description,
    row.category,
    Number(Number(row.amount).toFixed(2)),
    row.recurrence ?? null,
  ]);

@Injectable()
export class TransactionRepository {
  constructor(
    @InjectRepository(Transaction)
    private readonly repo: Repository<Transaction>,
    @InjectRepository(BudgetCategory)
    private readonly categoryRepo: Repository<BudgetCategory>,
  ) {}

  async create(
    transaction: Partial<Omit<Transaction, 'id'>>,
  ): Promise<Transaction> {
    // Match the service's spread-shape builder, which may carry `recurrence`
    // as either a value, null, or absent. Defaults still land via the
    // nullable column at the DB layer.
    const newTransaction = this.repo.create(transaction);
    return this.repo.save(newTransaction);
  }

  async createMany(
    transactions: Array<{
      date: Date;
      description: string;
      category: string;
      amount: number;
      recurrence: string | null;
    }>,
    userId: number,
  ): Promise<void> {
    if (!transactions.length) return;
    const now = new Date();
    await this.repo.insert(
      transactions.map((transaction) => ({
        ...transaction,
        user: { id: userId },
        createdAt: now,
        updatedAt: now,
      })),
    );
  }

  /**
   * D2.2 — the **spending** budget category this expense belongs to, or
   * `null` when no spending category matches the day and name.
   *
   * Overlapping spending budgets are allowed: when several candidates exist,
   * the most specific one wins — narrowest window first (monthly beats
   * yearly), then the most recent start, then the lowest id. The ranking is
   * the same one used by the legacy read fallback, so a row is never
   * counted by two budgets and re-reading the budget is deterministic.
   * Savings budgets are excluded: they are manual goals and never consume
   * transactions.
   */
  async findBestBudgetCategoryId({
    userId,
    day,
    category,
  }: {
    userId: number;
    day: string;
    category: string;
  }): Promise<number | null> {
    const rows: Array<{ id: number }> = await this.categoryRepo.query(
      `SELECT bc."id"
         FROM "bg_public"."budget_categories" AS bc
         JOIN "bg_public"."budgets" AS b ON b."id" = bc."budgetId"
        WHERE b."userId" = $1
          AND b."type" = 'spending'
          AND $2::date BETWEEN b."startDate" AND b."endDate"
          AND lower(bc."name") = lower($3)
        ORDER BY (b."endDate" - b."startDate") ASC,
                 b."startDate" DESC,
                 bc."id" ASC
        LIMIT 1`,
      [userId, day, category],
    );
    return rows[0] ? Number(rows[0].id) : null;
  }

  /** Ownership check for an explicitly chosen budget category. */
  async findOwnedBudgetCategoryId(
    categoryId: number,
    userId: number,
  ): Promise<number | null> {
    const row = await this.categoryRepo
      .createQueryBuilder('bc')
      .innerJoin(Budget, 'b', 'b.id = bc."budgetId"')
      .select('bc.id', 'id')
      .where('bc.id = :categoryId', { categoryId })
      .andWhere('b."userId" = :userId', { userId })
      .getRawOne<{ id: number }>();
    return row ? Number(row.id) : null;
  }

  /**
   * Ownership check for a category that belongs to a **savings** budget.
   * Used to keep a deposit's attribution when its row is edited: the normal
   * resolver only looks at spending categories, so a plain edit used to
   * unlink the deposit and silently shrink the goal.
   */
  async findOwnedSavingsCategoryId(
    categoryId: number,
    userId: number,
  ): Promise<number | null> {
    const row = await this.categoryRepo
      .createQueryBuilder('bc')
      .innerJoin(Budget, 'b', 'b.id = bc."budgetId"')
      .select('bc.id', 'id')
      .where('bc.id = :categoryId', { categoryId })
      .andWhere('b."userId" = :userId', { userId })
      .andWhere("b.type = 'savings'")
      .getRawOne<{ id: number }>();
    return row ? Number(row.id) : null;
  }

  /**
   * D2.2 catch-up linker for write paths that insert many rows at once
   * (imports). Runs one set-based UPDATE and links every still-`NULL` row
   * that has at least one spending candidate, choosing the most specific
   * one with the same ranking as `findBestBudgetCategoryId`. Returns how
   * many rows received a link.
   */
  async linkBudgetCategories(userId: number): Promise<number> {
    const rows: Array<{ id: number }> = await this.repo.query(
      `WITH candidates AS (
         SELECT t."id" AS "transactionId",
                bc."id" AS "budgetCategoryId",
                ROW_NUMBER() OVER (
                  PARTITION BY t."id"
                  ORDER BY (b."endDate" - b."startDate") ASC,
                           b."startDate" DESC,
                           bc."id" ASC
                ) AS rn
           FROM "bg_public"."transactions" AS t
           JOIN "bg_public"."budgets" AS b
             ON b."userId" = t."userId"
            AND b."type" = 'spending'
            AND t."date" BETWEEN b."startDate" AND b."endDate"
           JOIN "bg_public"."budget_categories" AS bc
             ON bc."budgetId" = b."id"
            AND lower(bc."name") = lower(t."category")
          WHERE t."userId" = $1
            AND t."budgetCategoryId" IS NULL
            AND t."amount" < 0
       )
       UPDATE "bg_public"."transactions" AS t
          SET "budgetCategoryId" = c."budgetCategoryId"
         FROM candidates AS c
        WHERE c."transactionId" = t."id"
          AND c."rn" = 1
       RETURNING t."id" AS id`,
      [userId],
    );
    return rows.length;
  }

  /** Durable idempotency receipt for an import retry. */
  async findImportReceipt(
    userId: number,
    idempotencyKey: string,
  ): Promise<{
    id: number;
    payloadHash: string;
    createdCount: number;
    fingerprintVersion: number;
  } | null> {
    const rows: Array<{
      id: number;
      payloadHash: string;
      createdCount: number;
      fingerprintVersion: number;
    }> = await this.repo.query(
      `SELECT "id", "payloadHash", "createdCount", "fingerprintVersion"
         FROM "bg_public"."transaction_import_receipts"
        WHERE "userId" = $1 AND "idempotencyKey" = $2`,
      [userId, idempotencyKey],
    );
    const row = rows[0];
    return row
      ? {
          ...row,
          id: Number(row.id),
          fingerprintVersion: Number(row.fingerprintVersion),
        }
      : null;
  }

  /**
   * Inserts the imported rows and their receipt atomically. If the unique
   * `(userId, idempotencyKey)` constraint fires, the transaction rolls back
   * and the caller re-reads the winning receipt.
   */
  async insertImportWithReceipt({
    userId,
    items,
    categories = [],
    idempotencyKey,
    payloadHash,
  }: {
    userId: number;
    items: ImportedRow[];
    categories?: ImportedCategory[];
    idempotencyKey: string;
    payloadHash: string;
  }): Promise<number> {
    return this.repo.manager.transaction(async (manager) => {
      const now = new Date();
      // `fingerprintVersion` 2 means this receipt's hash covers the rows and
      // the categories the import writes; receipts from before that carry the
      // column default and are compared with rows alone.
      const [receipt]: Array<{ id: number }> = await manager.query(
        `INSERT INTO "bg_public"."transaction_import_receipts"
           ("userId", "idempotencyKey", "payloadHash", "createdCount", "tracksRows", "fingerprintVersion")
         VALUES ($1, $2, $3, $4, true, 2)
         RETURNING "id"`,
        [userId, idempotencyKey, payloadHash, items.length],
      );
      const receiptId = Number(receipt.id);
      if (items.length > 0) {
        await manager.getRepository(Transaction).insert(
          items.map((item) => ({
            ...item,
            importReceiptId: receiptId,
            importSourceKey: importRowKey(item),
            user: { id: userId },
            createdAt: now,
            updatedAt: now,
          })),
        );
      }
      // The categories travel with the rows: a request whose category list is
      // rejected fails validation before anything is written, so the ledger
      // never keeps transactions whose categories were refused.
      await this.insertImportCategories(manager, userId, categories);
      return items.length;
    });
  }

  /** Creates the categories of an import outside the receipt path. */
  async insertCategories(
    userId: number,
    categories: ImportedCategory[],
  ): Promise<void> {
    if (!categories.length) return;
    await this.insertImportCategories(this.repo.manager, userId, categories);
  }

  /**
   * Creates the categories an import carries, skipping names the user already
   * has. Runs inside the caller's transaction, so rows, receipt and categories
   * are written or refused together.
   */
  private async insertImportCategories(
    manager: EntityManager,
    userId: number,
    categories: ImportedCategory[],
  ): Promise<void> {
    if (!categories.length) return;
    const existing: Array<{ name: string }> = await manager.query(
      `SELECT "name" FROM "bg_public"."expense_categories" WHERE "userId" = $1`,
      [userId],
    );
    const known = new Set(
      existing.map((row) => row.name.trim().toLocaleLowerCase()),
    );
    const now = new Date();
    for (const category of categories) {
      const name = category.name.trim();
      const key = name.toLocaleLowerCase();
      if (!name || known.has(key)) continue;
      known.add(key);
      await manager.query(
        `INSERT INTO "bg_public"."expense_categories"
           ("name", "value", "userId", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5)`,
        [name, category.value, userId, now, now],
      );
    }
  }

  /**
   * Inserts the rows of a replayed import that no longer exist.
   *
   * Only the receipt's own rows are compared — the rest of the ledger is
   * irrelevant — so a full deletion puts the whole import back and a partial
   * one puts back just the deleted lines, without duplicating the survivors.
   * The receipt row is locked while reconciling, so two simultaneous
   * re-uploads of the same file cannot insert the same missing row twice.
   */
  async reconcileImport({
    userId,
    receiptId,
    items,
  }: {
    userId: number;
    receiptId: number;
    items: ImportedRow[];
  }): Promise<number> {
    return this.repo.manager.transaction(async (manager) => {
      const receipts: Array<{ id: number; tracksRows: boolean }> =
        await manager.query(
          `SELECT "id", "tracksRows"
             FROM "bg_public"."transaction_import_receipts"
            WHERE "id" = $1 AND "userId" = $2
            FOR UPDATE`,
          [receiptId, userId],
        );
      const receipt = receipts[0];
      if (!receipt) return 0;

      // A receipt written before rows were tracked cannot say what it created:
      // its rows carry no source key, so an empty set does not mean "all were
      // deleted". Those receipts keep the plain zero-insert replay instead of
      // reinserting a batch that is most likely still there.
      if (!receipt.tracksRows) return 0;

      // The comparison uses the key frozen at insertion, not the row's current
      // values: an edited transaction is still the same spreadsheet row.
      const existing: Array<{ importSourceKey: string | null }> =
        await manager.query(
          `SELECT "importSourceKey"
             FROM "bg_public"."transactions"
            WHERE "userId" = $1 AND "importReceiptId" = $2`,
          [userId, receiptId],
        );

      const present = new Map<string, number>();
      for (const row of existing) {
        if (!row.importSourceKey) continue;
        present.set(
          row.importSourceKey,
          (present.get(row.importSourceKey) ?? 0) + 1,
        );
      }
      const missing = items.filter((item) => {
        const key = importRowKey(item);
        const count = present.get(key) ?? 0;
        if (count > 0) {
          present.set(key, count - 1);
          return false;
        }
        return true;
      });
      if (!missing.length) return 0;

      const now = new Date();
      await manager.getRepository(Transaction).insert(
        missing.map((item) => ({
          ...item,
          importReceiptId: receiptId,
          importSourceKey: importRowKey(item),
          user: { id: userId },
          createdAt: now,
          updatedAt: now,
        })),
      );
      return missing.length;
    });
  }

  async findByUser(userId: number): Promise<User> {
    const userRepo = this.repo.manager.getRepository(User);
    const user = await userRepo.findOne({
      where: { id: userId },
      relations: ['transactions'],
    });
    if (!user) {
      throw new NotFoundException(`User with ID ${userId} not found`);
    }
    return user;
  }

  /**
   * Full ledger slice for a download: no pagination, ordered like the list
   * (newest first) and shaped with the owner label the client shows.
   *
   * The `where` clauses mirror the browser filters (inclusive date range,
   * signed amount bounds, category names) so an export cannot drift from the
   * table the user is looking at.
   */
  async findForExport({
    userIds,
    filters,
    sharedOnly = false,
  }: {
    userIds: number[];
    filters: TransactionExportFilters;
    /** Family panel: only the rows its owner published to the family. */
    sharedOnly?: boolean;
  }) {
    const qb = this.repo
      .createQueryBuilder('transaction')
      .leftJoin('transaction.user', 'user')
      .addSelect(['user.id', 'user.name', 'user.surname'])
      .where('transaction.userId IN (:...userIds)', { userIds })
      .orderBy('transaction.date', 'DESC')
      .addOrderBy('transaction.id', 'DESC');

    if (sharedOnly) {
      qb.andWhere('transaction.isShared = true');
    }

    if (filters.type === 'income') {
      qb.andWhere('transaction.amount > 0');
    } else if (filters.type === 'expense') {
      qb.andWhere('transaction.amount < 0');
    }
    if (filters.dateFrom) {
      qb.andWhere('transaction.date >= :dateFrom', {
        dateFrom: filters.dateFrom,
      });
    }
    if (filters.dateTo) {
      qb.andWhere('transaction.date <= :dateTo', { dateTo: filters.dateTo });
    }
    if (filters.categories?.length) {
      qb.andWhere('transaction.category IN (:...categories)', {
        categories: filters.categories,
      });
    }
    if (filters.minAmount !== undefined) {
      qb.andWhere('transaction.amount >= :minAmount', {
        minAmount: filters.minAmount,
      });
    }
    if (filters.maxAmount !== undefined) {
      qb.andWhere('transaction.amount <= :maxAmount', {
        maxAmount: filters.maxAmount,
      });
    }

    const rows = await qb.getMany();
    return rows.map(({ user, ...transaction }) => ({
      ...transaction,
      owner: rowOwner(user),
    }));
  }

  async findOne(id: number, userId: number): Promise<Transaction> {
    const transaction = await this.repo.findOne({
      where: { id, user: { id: userId } },
      relations: ['user'],
    });
    if (!transaction) {
      throw new NotFoundException(`Transaction with ID ${id} not found`);
    }
    return transaction;
  }

  /**
   * Saves the edit and settles the account behind the row in one DB
   * transaction: a deposit that gets bigger takes the difference out of the
   * card, one that gets smaller (or stops being a deposit) gives money back,
   * and an edit that cannot be covered is refused whole. A crash can never
   * leave the row and the balance disagreeing.
   */
  async update(
    data: Partial<Transaction> & { id: number },
    userId: number,
  ): Promise<Transaction> {
    const {
      id,
      date,
      description,
      category,
      amount,
      recurrence,
      budgetCategoryId,
      isSavingsDeposit,
      isShared,
    } = data;
    return this.repo.manager.transaction(async (manager) => {
      const transactions = manager.getRepository(Transaction);
      // findOneOrFail with the userId where-clause: throws
      // EntityNotFoundError if the row does not belong to the user — the
      // service layer lets this bubble up wrapped as NotFoundException so
      // the controller returns a clean 404 (not a 403, on purpose: avoid
      // leaking ownership existence).
      const transaction = await transactions.findOneOrFail({
        where: { id, user: { id: userId } },
        lock: { mode: 'pessimistic_write' },
      });
      const before = accountSide(transaction);
      const previous = editSnapshot(transaction);
      if (date !== undefined) {
        transaction.date = date;
      }
      transaction.description = description;
      transaction.category = category;
      transaction.amount = amount;
      // Partial-update contract: omitted = preserve, explicit value = overwrite.
      // The `undefined` check is critical — a default parameter (e.g. `= null`)
      // would coerce it to null and silently wipe an existing recurrence.
      if (recurrence !== undefined) {
        transaction.recurrence = recurrence;
      }
      // D2.2: the service always sends the key (number or null), so an update
      // that turns an expense into income clears a stale attribution instead
      // of keeping it silently.
      if (budgetCategoryId !== undefined) {
        transaction.budgetCategoryId = budgetCategoryId;
      }
      if (isSavingsDeposit !== undefined) {
        transaction.isSavingsDeposit = isSavingsDeposit;
      }
      if (isShared !== undefined) {
        transaction.isShared = isShared;
      }
      await transactions.save(transaction);
      await this.settleAccounts(manager, userId, before, accountSide(transaction));

      // RF-04: a contribution is an entry that moves money. Keep the values
      // the edit replaced so the change can be explained later; a save that
      // changes no amount leaves no row.
      const saved = editSnapshot(transaction);
      // Either side counts: an edit that removes the account or the budget
      // link also moved money, and it must be explained too.
      const movesMoney =
        previous.cardId != null ||
        saved.cardId != null ||
        previous.budgetCategoryId != null ||
        saved.budgetCategoryId != null;
      if (movesMoney && previous.amount !== saved.amount) {
        await manager.getRepository(TransactionEdit).save(
          manager.getRepository(TransactionEdit).create({
            transactionId: transaction.id,
            userId,
            before: previous,
            after: saved,
          }),
        );
      }
      return transaction;
    });
  }

  /** Deletes the row and gives its money back to the account, in one go. */
  async delete(id: number, userId: number): Promise<boolean> {
    return this.repo.manager.transaction(async (manager) => {
      const transactions = manager.getRepository(Transaction);
      // Where-clause lookup scopes the row to the owning user; a foreign id
      // finds nothing and the caller reads that as "not found".
      const transaction = await transactions.findOne({
        where: { id, user: { id: userId } },
        lock: { mode: 'pessimistic_write' },
      });
      if (!transaction) return false;

      const before = accountSide(transaction);
      await manager.delete(Transaction, { id });
      await this.settleAccounts(manager, userId, before, EMPTY_ACCOUNT_SIDE);
      return true;
    });
  }

  /**
   * Applies the difference between the account side of the row before and
   * after the write: refunds what the old version took, then charges what the
   * new version takes. Same card cancels out to the net difference.
   */
  private async settleAccounts(
    manager: EntityManager,
    userId: number,
    before: AccountSide,
    after: AccountSide,
  ): Promise<void> {
    const sameCard = before.cardId != null && before.cardId === after.cardId;
    if (sameCard) {
      await this.settleOneCard(manager, userId, before.cardId!, before, after);
      return;
    }
    if (before.cardId != null) {
      await this.settleOneCard(manager, userId, before.cardId, before, EMPTY_ACCOUNT_SIDE);
    }
    if (after.cardId != null) {
      await this.settleOneCard(manager, userId, after.cardId, EMPTY_ACCOUNT_SIDE, after);
    }
  }

  private async settleOneCard(
    manager: EntityManager,
    userId: number,
    cardId: number,
    before: AccountSide,
    after: AccountSide,
  ): Promise<void> {
    const card = await manager.getRepository(Card).findOne({
      where: { id: cardId, user: { id: userId } },
      lock: { mode: 'pessimistic_write' },
    });
    if (!card) return;

    let balance = Number(card.balance);
    if (before.cardId === card.id) {
      balance = movedBalance(balance, refundCardDelta(card, before.amount));
    }
    if (after.cardId === card.id) {
      if (cannotCoverDeposit({ ...card, balance }, after.amount)) {
        throw insufficientFundsError();
      }
      balance = movedBalance(balance, depositCardDelta(card, after.amount));
    }
    if (balance === Number(card.balance)) return;

    card.balance = balance;
    card.updatedAt = new Date();
    await manager.getRepository(Card).save(card);
  }

  async deleteAllTransactions(userId: number) {
    try {
      const user = await this.findByUser(userId);
      if (!user) {
        throw new NotFoundException('User not found');
      }
      if (user.transactions.length === 0) {
        return { message: 'No transactions found for this user' };
      }
      const transactions = user.transactions;
      // Erasing the history also empties the accounts: every deposit linked to
      // a card is refunded before its row goes, so the balance keeps matching
      // the movements the user can still see.
      await this.repo.manager.transaction(async (manager) => {
        for (const transaction of transactions) {
          const side = accountSide(transaction);
          if (side.cardId != null) {
            await this.settleAccounts(manager, userId, side, EMPTY_ACCOUNT_SIDE);
          }
        }
        await manager.remove(transactions);
      });
    } catch (error) {
      console.error('Error deleting transactions:', error);
      throw new InternalServerErrorException('Error deleting transactions');
    }
  }

  /**
   * `userIds` is what the family sharing flags resolved to; `userId` stays for
   * the callers that only ever read one account. A private member is excluded
   * by leaving their id out of the list, never by post-filtering rows.
   */
  async findAndCount({
    offset,
    limit,
    userId,
    userIds,
    type,
    sharedOnly,
  }: {
    offset: number;
    limit: number;
    userId: number;
    userIds?: number[];
    type?: 'income' | 'expense';
    /** Group panel: only rows its owner published to the family. */
    sharedOnly?: boolean;
  }) {
    // Phase 3 (T3.3): apply a sign-convention where-clause only when the
    // controller forwarded an explicit `type` filter. Omitting the key
    // when `type` is undefined preserves every existing caller's
    // behavior (transactionPage passes no `type` and expects the full
    // unfiltered list).
    const baseWhere: Record<string, unknown> = {
      user: { id: In(userIds?.length ? userIds : [userId]) },
    };
    if (type === 'income') {
      baseWhere.amount = MoreThan(0);
    } else if (type === 'expense') {
      baseWhere.amount = LessThan(0);
    }

    const where = sharedOnly ? { ...baseWhere, isShared: true } : baseWhere;

    const [rows, total] = await this.repo.findAndCount({
      where,
      skip: offset,
      take: limit,
      order: {
        date: 'DESC',
        createdAt: 'DESC',
        id: 'DESC',
      },
      // The list now mixes the caller's rows with the ones their family
      // published, so each row carries its owner's label. The select keeps
      // that lookup to the name: the password hash and the refresh token are
      // never read for a list response.
      relations: { user: true },
      select: {
        id: true,
        date: true,
        description: true,
        category: true,
        budgetCategoryId: true,
        amount: true,
        recurrence: true,
        isSavingsDeposit: true,
        isShared: true,
        importReceiptId: true,
        importSourceKey: true,
        createdAt: true,
        updatedAt: true,
        user: { id: true, name: true, surname: true },
      },
    });
    return {
      transactions: rows.map(({ user, ...transaction }) => ({
        ...transaction,
        owner: rowOwner(user),
      })),
      meta: {
        total,
        offset,
        limit,
        nextOffset: offset + limit < total ? offset + limit : null,
      },
    };
  }
}
