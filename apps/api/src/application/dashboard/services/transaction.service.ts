import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { createHash } from 'crypto';
import { CreateTransactionDto } from '../dto/create-transaction.dto';
import { TransactionRepository } from '@adapters/dashboard/persistence/transaction.repository';
import { UpdateTransactionDto } from '../dto/update-transaction.dto';
import { User } from '@domain/user/user.entity';
import { UserRepositoryImpl } from '@adapters/user/persistence/user.repository';
import { ImportTransactionItemDto } from '../dto/import-transactions.dto';
import { FamilyScopeService } from '@application/group/family-scope.service';
import { GroupEventsService } from '@application/group/group-events.service';
import { TransactionExportFilters } from '@domain/dashboard/transaction-export-filters';
import { DashboardScope, isGroupScope } from './dashboard-scope';

/**
 * Money is stored with two decimals. Historical rows written by the
 * removed currency-conversion flow can carry float residue
 * (`62.787499999999994`), so every write is normalized here rather than
 * trusting the client to round before sending.
 */
const roundToCents = (value: number): number =>
  Number(Number(value).toFixed(2));

/**
 * Calendar day (`YYYY-MM-DD`) of a DTO date. Transaction and budget dates are
 * Postgres `date` columns, so the comparison must not depend on the server
 * timezone: the ISO day the client sent is the day the user picked.
 */
const calendarDay = (value: Date | string): string =>
  typeof value === 'string'
    ? value.slice(0, 10)
    : value.toISOString().slice(0, 10);

/**
 * Deterministic form of the categories an import writes, so the receipt can
 * fingerprint them: the same batch sent in another order is the same write,
 * and a changed value is a different one.
 */
const canonicalCategories = (
  categories: Array<{ name: string; value: number }>,
): string =>
  JSON.stringify(
    [...categories]
      .map((category) => ({
        name: category.name.trim(),
        value: Number(category.value),
      }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.value - b.value),
  );

/** Case-insensitive category key used to detect an unchanged category. */
const categoryKey = (name: string | undefined): string =>
  (name ?? '').trim().toLowerCase();

@Injectable()
export class TransactionService {
  constructor(
    private readonly transactionRepo: TransactionRepository,
    private readonly userRepo: UserRepositoryImpl,
    private readonly family: FamilyScopeService,
    // Optional only for the small unit tests that build this service by hand;
    // the DashboardModule always provides it through the imported GroupModule.
    @Optional()
    private readonly familyEvents?: GroupEventsService,
  ) {}

  async createTransaction(
    userId: number,
    dto: Omit<CreateTransactionDto, 'id'>,
  ) {
    // `findByUser` throws NotFoundException if user doesn't exist, so no need for a null check
    const user = await this.transactionRepo.findByUser(userId);

    const budgetCategoryId = await this.resolveBudgetCategoryId(userId, {
      date: dto.date,
      category: dto.category,
      amount: dto.amount,
      explicitId: dto.budgetCategoryId,
    });

    // The family panel is driven by this per-row flag. When the caller did not
    // decide in the form, their "share my transactions" switch answers for
    // them — the switch seeds new rows, it never rewrites old ones.
    const isShared =
      dto.isShared ??
      (await this.family.sharesNewItemsByDefault?.(userId, 'transactions')) ??
      false;

    // Normalize `recurrence` so the built object fully satisfies the entity's
    // nullable column contract — `Omit<Transaction, 'id'>` requires the field
    // (it can be `null`, but not `undefined`).
    const transaction = {
      ...dto,
      isShared,
      budgetCategoryId,
      amount: roundToCents(dto.amount),
      recurrence: dto.recurrence ?? null,
      user: { id: user.id } as User,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const created = await this.transactionRepo.create(transaction);
    await this.notifyFamilyDataChanged(userId);
    return created;
  }

  /**
   * Imports up to 1,000 rows. `Idempotency-Key` makes retries safe:
   * the same key + payload replays the original outcome instead of
   * inserting the extract twice; a reused key with a different payload is
   * a 409. Without a key the legacy one-shot behaviour is preserved.
   *
   * Exact duplicate lines inside the same payload are dropped and reported
   * as `skippedDuplicates` (two identical coffees on different days are
   * still kept: the date is part of the identity).
   *
   * `categories` are the workbook's own categories. They are written with the
   * rows and the receipt, so both halves are validated together and a replay
   * never re-creates a category the user deleted after the import.
   */
  async importTransactions(
    userId: number,
    items: ImportTransactionItemDto[],
    idempotencyKey?: string,
    categories?: Array<{ name: string; value: number }>,
  ) {
    const user = await this.userRepo.findById(userId);
    if (!user) throw new NotFoundException('User not found');

    const normalized = items.map((item) => ({
      ...item,
      date: new Date(item.date),
      amount: roundToCents(item.amount),
      recurrence: item.recurrence ?? null,
    }));

    const identity = (item: (typeof normalized)[number]) =>
      JSON.stringify([
        calendarDay(item.date),
        item.description,
        item.category,
        item.amount,
        item.recurrence,
      ]);
    const deduped = [
      ...new Map(normalized.map((item) => [identity(item), item])).values(),
    ];
    const skippedDuplicates = normalized.length - deduped.length;

    if (idempotencyKey !== undefined) {
      const key = idempotencyKey.trim();
      if (!/^[A-Za-z0-9_-]{8,128}$/.test(key)) {
        throw new BadRequestException(
          'Idempotency-Key must be 8-128 characters of [A-Za-z0-9_-]',
        );
      }

      const rowsPayload = JSON.stringify(
        deduped.map((item) => ({
          date: calendarDay(item.date),
          description: item.description,
          category: item.category,
          amount: item.amount,
          recurrence: item.recurrence,
        })),
      );
      // Version 2 covers the categories written with the rows. Version 1 (the
      // column default, kept by every receipt written before that) hashed the
      // rows alone, so a retry of an older import still matches while a reused
      // key with a changed category batch is a conflict instead of a silent
      // "already imported".
      const payloadHash = createHash('sha256')
        .update(rowsPayload)
        .digest('hex');
      const payloadFingerprint = createHash('sha256')
        .update(`${rowsPayload}\n${canonicalCategories(categories ?? [])}`)
        .digest('hex');
      const expectedHash = (version: number) =>
        version >= 2 ? payloadFingerprint : payloadHash;

      const existing = await this.transactionRepo.findImportReceipt(
        userId,
        key,
      );
      if (existing) {
        if (
          existing.payloadHash !== expectedHash(existing.fingerprintVersion)
        ) {
          throw new ConflictException(
            'Idempotency-Key reused with a different payload',
          );
        }
        // A retry is answered from the receipt, but the rows it created can
        // have been deleted since. Reconcile only what is missing from that
        // receipt's own set: an ordinary retry still inserts nothing, while a
        // full or partial deletion comes back without duplicating the rows
        // that survived.
        const restored = await this.transactionRepo.reconcileImport({
          userId,
          receiptId: existing.id,
          items: deduped,
        });
        if (restored > 0) {
          await this.transactionRepo.linkBudgetCategories(userId);
          await this.notifyFamilyDataChanged(userId);
        }
        return {
          created: restored,
          createdCount: existing.createdCount,
          skippedDuplicates,
          replayed: true,
        };
      }

      try {
        await this.transactionRepo.insertImportWithReceipt({
          userId,
          items: deduped,
          categories: categories ?? [],
          idempotencyKey: key,
          payloadHash: payloadFingerprint,
        });
      } catch (error) {
        // Concurrent retry won the unique constraint: replay its receipt if
        // the payload is identical, otherwise refuse the reused key.
        const code = (error as { driverError?: { code?: string } })?.driverError
          ?.code;
        if (code === '23505') {
          const winner = await this.transactionRepo.findImportReceipt(
            userId,
            key,
          );
          if (
            winner &&
            winner.payloadHash === expectedHash(winner.fingerprintVersion)
          ) {
            return {
              created: 0,
              createdCount: winner.createdCount,
              skippedDuplicates,
              replayed: true,
            };
          }
          throw new ConflictException(
            'Idempotency-Key reused with a different payload',
          );
        }
        throw error;
      }

      // D2.2: one set-based UPDATE links every inserted row that has a
      // spending candidate (best window wins).
      await this.transactionRepo.linkBudgetCategories(userId);
      if (deduped.length > 0) await this.notifyFamilyDataChanged(userId);
      return {
        created: deduped.length,
        skippedDuplicates,
        replayed: false,
      };
    }

    await this.transactionRepo.createMany(deduped, userId);
    await this.transactionRepo.insertCategories(userId, categories ?? []);
    await this.transactionRepo.linkBudgetCategories(userId);
    if (deduped.length > 0) await this.notifyFamilyDataChanged(userId);
    return { created: deduped.length, skippedDuplicates, replayed: false };
  }

  async getTransactionsByUser({
    userId,
    offset,
    limit,
    type,
    scope = 'personal',
  }: {
    userId: number;
    offset: number;
    limit: number;
    type?: 'income' | 'expense';
    scope?: DashboardScope;
  }) {
    // Verify user exists — `findById` returns null if not found
    const user = await this.userRepo.findById(userId);
    if (!user) {
      throw new NotFoundException(`User with ID ${userId} not found`);
    }

    // The personal ledger is the caller's own rows. The family panel reads
    // the members' rows, narrowed to the ones they published, so a private
    // movement never shows up in somebody else's list.
    const group = isGroupScope(scope);
    const userIds = await this.readScopeUserIds(userId, scope);

    // Query the database directly instead of relying on an eager-loaded relation.
    // Phase 3 (T3.3): forward the optional `type` filter to the repository,
    // which applies a sign-convention where-clause (MoreThan(0) / LessThan(0))
    // when present. Omitted type returns all transactions — preserves
    // existing callers (transactionPage) unchanged.
    const result = await this.transactionRepo.findAndCount({
      offset,
      limit,
      userId,
      userIds,
      type,
      sharedOnly: group,
    });

    // The list can mix rows saved in other members' currencies. The reader
    // sees their own unit, so foreign rows are converted before they leave
    // the API; the stored amount is untouched.
    const rates = await this.family.ratesFor?.(userId, userIds);
    if (!rates || ![...rates.values()].some((rate) => rate !== 1)) {
      return result;
    }

    return {
      ...result,
      transactions: result.transactions.map((row) => {
        const rate = rates.get(row.owner.userId) ?? 1;
        return rate === 1
          ? row
          : { ...row, amount: roundToCents(row.amount * rate) };
      }),
    };
  }

  /**
   * Every row the requesting account may read, narrowed by the filters the
   * transactions page applies in the browser. Used by the export so the file
   * matches the table on screen (same family visibility, same criteria).
   */
  /**
   * The accounts a read covers: the family's when asking for the group panel,
   * the caller alone otherwise (and when the family cannot be resolved).
   */
  private async readScopeUserIds(
    userId: number,
    scope: DashboardScope,
  ): Promise<number[]> {
    if (!isGroupScope(scope)) return [userId];
    const groupIds = await this.family.groupMemberIds(userId);
    return groupIds.length ? groupIds : [userId];
  }

  async getTransactionsForExport(
    userId: number,
    filters: TransactionExportFilters,
    scope: DashboardScope = 'personal',
  ) {
    const user = await this.userRepo.findById(userId);
    if (!user) {
      throw new NotFoundException(`User with ID ${userId} not found`);
    }

    // The file mirrors the surface that asked for it: a personal export is
    // the caller's own ledger, a family one is the members' published rows.
    const group = isGroupScope(scope);
    const userIds = await this.readScopeUserIds(userId, scope);

    const rows = await this.transactionRepo.findForExport({
      userIds,
      filters,
      sharedOnly: group,
    });

    // Keep the exported file in the same unit as the table. Otherwise a
    // relative's amount would be labelled with the caller's currency while
    // its number still belonged to the relative's.
    const rates = await this.family.ratesFor?.(userId, userIds);
    if (!rates || ![...rates.values()].some((rate) => rate !== 1)) {
      return rows;
    }
    return rows.map((row) => {
      const rate = rates.get(row.owner.userId) ?? 1;
      return rate === 1
        ? row
        : { ...row, amount: roundToCents(row.amount * rate) };
    });
  }

  async updateTransaction(
    userId: number,
    dto: Omit<UpdateTransactionDto, 'createdAt'>,
  ) {
    // Verify user exists - `findByUser` throws NotFoundException if not
    await this.transactionRepo.findByUser(userId);

    // Savings deposits are invisible to the spending resolver (savings
    // budgets are excluded there), so a plain description or amount edit
    // used to unlink the row and silently shrink the goal. Keep the link
    // while the row is still a negative outflow in the same category; an
    // explicit category or a sign/category change still re-resolves.
    const existing = await this.transactionRepo.findOne(dto.id, userId);
    // RF-04: editing only the amount of a contribution keeps the category it
    // was written into. A member's row points at the creator's category, which
    // the member does not own, so re-resolving by name would detach the money
    // from the shared budget on a plain amount edit. Changing the category or
    // turning the row into income still re-resolves below.
    const keepsBudgetLink =
      dto.budgetCategoryId === undefined &&
      existing.budgetCategoryId != null &&
      roundToCents(dto.amount) < 0 &&
      categoryKey(dto.category) === categoryKey(existing.category);

    // D2.2: re-resolve the attribution from the values being saved. Editing
    // an expense into income (or into another category/day) must not keep a
    // link that no longer describes the row.
    const budgetCategoryId = keepsBudgetLink
      ? existing.budgetCategoryId
      : await this.resolveBudgetCategoryId(userId, {
          date: dto.date,
          category: dto.category,
          amount: dto.amount,
          explicitId: dto.budgetCategoryId,
        });

    // Preserve `isSavingsDeposit` when an edit keeps the deposit's
    // classification (including when its savings goal was deleted and
    // `budgetCategoryId` is already null), and clear it in the same write
    // when the edit reclassifies the row as income or ordinary spending.
    const keepsDepositClassification =
      Boolean(existing.isSavingsDeposit) &&
      roundToCents(dto.amount) < 0 &&
      categoryKey(dto.category) === categoryKey(existing.category) &&
      dto.budgetCategoryId === undefined &&
      (keepsBudgetLink || budgetCategoryId === null);

    // `recurrence` is intentionally NOT seeded separately — the repo's
    // destructured-undefined guard preserves the existing value when the
    // dto omits the field (matches the partial-update contract on the
    // controller). The userId is forwarded to the repo so the WHERE clause
    // also filters — defence in depth: even if this service ever gets
    // called with a foreign id, the SQL will refuse it.
    const transaction = {
      ...dto,
      budgetCategoryId,
      ...(existing.isSavingsDeposit
        ? { isSavingsDeposit: keepsDepositClassification }
        : {}),
      ...(typeof dto.amount === 'number'
        ? { amount: roundToCents(dto.amount) }
        : {}),
      user: { id: userId } as User,
      updatedAt: new Date(),
    };
    const updated = await this.transactionRepo.update(transaction, userId);
    await this.notifyFamilyDataChanged(userId);
    return updated;
  }
  /**
   * D2.2: decides the `budgetCategoryId` frozen with the row.
   *
   * - incomes (`amount >= 0`) never carry an attribution, even if a client
   *   sends one — they cannot consume a spending limit;
   * - an explicit id must belong to the caller (404 otherwise, without
   *   leaking whether it exists for somebody else);
   * - otherwise the server links only an unambiguous match (exactly one
   *   spending category for that day and name). Ambiguous rows stay `NULL`
   *   and readers keep the legacy window + name fallback.
   */
  private async resolveBudgetCategoryId(
    userId: number,
    input: {
      date: Date | string;
      category: string;
      amount: number;
      explicitId?: number;
    },
  ): Promise<number | null> {
    if (input.amount >= 0) {
      return null;
    }

    if (input.explicitId !== undefined && input.explicitId !== null) {
      const owned = await this.transactionRepo.findOwnedBudgetCategoryId(
        input.explicitId,
        userId,
      );
      if (owned === null) {
        throw new NotFoundException(
          `Budget category ${input.explicitId} not found`,
        );
      }
      return owned;
    }

    return this.transactionRepo.findBestBudgetCategoryId({
      userId,
      day: calendarDay(input.date),
      category: input.category,
    });
  }

  async deleteTransaction(
    transactionId: number,
    userId: number,
  ): Promise<boolean> {
    // The repo's `delete` performs a WHERE-scoped DELETE and reports
    // affected row count, so a foreign-id attempt is a no-op (returns
    // false). No need for an explicit `findOne + ownership` round-trip
    // here.
    const deleted = await this.transactionRepo.delete(transactionId, userId);
    if (deleted) await this.notifyFamilyDataChanged(userId);
    return deleted;
  }

  /**
   * Deletes the requested transactions; ids the user does not own are ignored.
   * The bulk path is taken only when the request covers the whole owned set
   * (a same-size payload of foreign ids used to wipe the history).
   */
  async deleteAllTransactions(userId: number, transactionIds: number[]) {
    const user = await this.transactionRepo.findByUser(userId);
    const owned = user.transactions;
    const requested = new Set(transactionIds);

    const coversAllOwned =
      owned.length > 0 &&
      requested.size === owned.length &&
      owned.every((transaction) => requested.has(transaction.id));

    if (coversAllOwned) {
      await this.transactionRepo.deleteAllTransactions(userId);
      await this.notifyFamilyDataChanged(userId);
      return {
        message: 'All transactions deleted successfully',
      };
    }

    const transactionsToDelete = owned.filter((transaction) =>
      requested.has(transaction.id),
    );

    if (transactionsToDelete.length === 0) {
      return {
        message: 'No transactions to delete',
      };
    }

    // The repo's `delete` is now scoped by userId, so each row also gets
    // a WHERE userId = :userId check at SQL level. Foreign ids cannot
    // sneak through this loop even if `transactionsToDelete` is somehow
    // cross-contaminated.
    await Promise.all(
      transactionsToDelete.map((transaction) =>
        this.transactionRepo.delete(transaction.id, userId),
      ),
    );
    await this.notifyFamilyDataChanged(userId);

    return {
      message: 'Selected transactions deleted successfully',
    };
  }

  /**
   * Wakes the other devices of a family after a ledger write.
   *
   * The stream is an accelerator, not the source of truth: the sync revision
   * also includes shared rows, so a missed nudge (native WebView, a second API
   * replica, a temporarily closed connection) is still picked up by the poll.
   * A notification failure must never turn a committed transaction into an
   * error for its author.
   */
  private async notifyFamilyDataChanged(userId: number): Promise<void> {
    if (!this.familyEvents) return;
    try {
      const groupId = await this.family.groupIdForSharing?.(
        userId,
        'transactions',
      );
      if (groupId !== null && groupId !== undefined) {
        this.familyEvents.publish(groupId, 'data');
      }
    } catch {
      // Best effort: the revision poll is the safety net.
    }
  }
}
