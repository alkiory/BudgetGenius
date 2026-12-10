/**
 * RF-04 — editing a contribution moves the account and the budget together,
 * and leaves a trail of the change.
 *
 * Runs against a real Postgres because the rule spans three tables in one DB
 * transaction: the ledger row, the card and the edit history. The budget
 * total is read through its own repository, the same query the API uses.
 */
import { DataSource } from 'typeorm';
import * as path from 'path';
import { TransactionRepository } from '@adapters/dashboard/persistence/transaction.repository';
import { BudgetRepository } from '@adapters/dashboard/persistence/budget.repository';
import { Budget } from '@domain/dashboard/budget.entity';
import { BudgetCategory } from '@domain/dashboard/budget-category.entity';
import { Transaction } from '@domain/dashboard/transaction.entity';

const hasDatabase = Boolean(process.env.DB_HOST || process.env.DB_URL);
const describeDb = hasDatabase ? describe : describe.skip;

describeDb('Edited contribution keeps the budget and the account in sync', () => {
  let dataSource: DataSource;
  let transactions: TransactionRepository;
  let budgets: BudgetRepository;
  let userId: number;
  let cardId: number;
  let categoryId: number;
  let transactionId: number;

  const query = <T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> => dataSource.query(sql, params);

  const cardBalance = async (): Promise<number> => {
    const [row] = await query<{ balance: string }>(
      `SELECT "balance" FROM "bg_public"."cards" WHERE "id" = $1`,
      [cardId],
    );
    return Number(row.balance);
  };

  beforeAll(async () => {
    dataSource = new DataSource({
      type: 'postgres',
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5432', 10),
      username: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD || process.env.DB_PASS || 'postgres',
      database: process.env.DB_NAME || 'budgetgenius',
      schema: 'bg_public',
      entities: [path.join(__dirname, '../src/**/*.entity.{ts,js}')],
      synchronize: false,
      logging: false,
    });
    await dataSource.initialize();
    transactions = new TransactionRepository(
      dataSource.getRepository(Transaction),
      dataSource.getRepository(BudgetCategory),
    );
    budgets = new BudgetRepository(
      dataSource.getRepository(Budget),
      dataSource.getRepository(BudgetCategory),
      dataSource.getRepository(Transaction),
    );

    const [user] = await query<{ id: number }>(
      `INSERT INTO "bg_public"."users"
         ("name", "surname", "email", "password", "authProvider", "role",
          "isPremium", "createdAt", "updatedAt")
       VALUES ('Fixture', 'Edit', $1, 'x', 'email', 'user', true, now(), now())
       RETURNING "id"`,
      [`contribution-edit-${Date.now()}@example.test`],
    );
    userId = user.id;

    const [budget] = await query<{ id: number }>(
      `INSERT INTO "bg_public"."budgets"
         ("name", "period", "startDate", "endDate", "type", "isShared",
          "totalAllocated", "totalSpent", "userId", "createdAt", "updatedAt")
       VALUES ('Viaje', 'Monthly', CURRENT_DATE, CURRENT_DATE + 30, 'savings',
               false, 1000, 0, $1, now(), now())
       RETURNING "id"`,
      [userId],
    );

    const [category] = await query<{ id: number }>(
      `INSERT INTO "bg_public"."budget_categories"
         ("name", "allocated", "manualSpent", "spent", "budgetId",
          "createdAt", "updatedAt")
       VALUES ('Transport', 600, 0, 100, $1, now(), now())
       RETURNING "id"`,
      [budget.id],
    );
    categoryId = category.id;

    // 900 left because the original 100 contribution already left this card.
    const [card] = await query<{ id: number }>(
      `INSERT INTO "bg_public"."cards"
         ("name", "type", "last4", "balance", "creditLimit", "userId",
          "createdAt", "updatedAt")
       VALUES ('Cuenta', 'debit', '0002', 900, NULL, $1, now(), now())
       RETURNING "id"`,
      [userId],
    );
    cardId = card.id;

    const [created] = await query<{ id: number }>(
      `INSERT INTO "bg_public"."transactions"
         ("date", "description", "category", "amount", "cardId",
          "budgetCategoryId", "isSavingsDeposit", "userId",
          "createdAt", "updatedAt")
       VALUES (CURRENT_DATE, 'Aportación a Viaje', 'Transport', -100, $1, $2,
               true, $3, now(), now())
       RETURNING "id"`,
      [cardId, categoryId, userId],
    );
    transactionId = created.id;
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      const steps = [
        `DELETE FROM "bg_public"."transaction_edits" WHERE "userId" = $1`,
        `DELETE FROM "bg_public"."transactions" WHERE "userId" = $1`,
        `DELETE FROM "bg_public"."budget_categories" WHERE "budgetId" IN
           (SELECT "id" FROM "bg_public"."budgets" WHERE "userId" = $1)`,
        `DELETE FROM "bg_public"."budgets" WHERE "userId" = $1`,
        `DELETE FROM "bg_public"."cards" WHERE "userId" = $1`,
        `DELETE FROM "bg_public"."users" WHERE "id" = $1`,
      ];
      for (const sql of steps) {
        try {
          await query(sql, [userId]);
        } catch {
          /* best-effort cleanup */
        }
      }
      await dataSource.destroy();
    }
  });

  it('charges the difference when the contribution grows', async () => {
    await transactions.update(
      {
        id: transactionId,
        description: 'Aportación a Viaje',
        category: 'Transport',
        amount: -130,
      },
      userId,
    );

    await expect(cardBalance()).resolves.toBe(870);
    // The row keeps its budget link, so the goal reads the new amount.
    await expect(budgets.sumLinkedSavingsByCategory([userId])).resolves.toEqual(
      [expect.objectContaining({ categoryId, total: 130 })],
    );
  });

  it('gives money back when the contribution shrinks', async () => {
    await transactions.update(
      {
        id: transactionId,
        description: 'Aportación a Viaje',
        category: 'Transport',
        amount: -80,
      },
      userId,
    );

    await expect(cardBalance()).resolves.toBe(920);
    await expect(budgets.sumLinkedSavingsByCategory([userId])).resolves.toEqual(
      [expect.objectContaining({ categoryId, total: 80 })],
    );
  });

  it('keeps one history row per money change', async () => {
    const edits = await query<{ before: any; after: any }>(
      `SELECT "before", "after" FROM "bg_public"."transaction_edits"
        WHERE "transactionId" = $1 ORDER BY "id"`,
      [transactionId],
    );

    expect(edits).toHaveLength(2);
    expect(edits[0].before.amount).toBe(-100);
    expect(edits[0].after.amount).toBe(-130);
    expect(edits[0].after.budgetCategoryId).toBe(categoryId);
    expect(edits[1].before.amount).toBe(-130);
    expect(edits[1].after.amount).toBe(-80);
  });
});
