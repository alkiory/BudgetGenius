/**
 * RF-03 — the account and the ledger must never disagree.
 *
 * These cases run against a real Postgres database because the rule lives in
 * the repository (one DB transaction around the row and the card):
 *
 *   • editing a deposit up charges the card the difference;
 *   • an edit the card cannot cover is refused whole, row and balance intact;
 *   • editing a deposit down gives money back;
 *   • deleting the deposit returns everything it took.
 */
import { DataSource } from 'typeorm';
import * as path from 'path';
import { TransactionRepository } from '@adapters/dashboard/persistence/transaction.repository';
import { BudgetCategory } from '@domain/dashboard/budget-category.entity';
import { Transaction } from '@domain/dashboard/transaction.entity';

const hasDatabase = Boolean(process.env.DB_HOST || process.env.DB_URL);
const describeDb = hasDatabase ? describe : describe.skip;

describeDb('Savings deposit keeps its account in sync (database)', () => {
  let dataSource: DataSource;
  let repo: TransactionRepository;
  let userId: number;
  let cardId: number;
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

  const rowAmount = async (): Promise<number> => {
    const [row] = await query<{ amount: string }>(
      `SELECT "amount" FROM "bg_public"."transactions" WHERE "id" = $1`,
      [transactionId],
    );
    return Number(row.amount);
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
    repo = new TransactionRepository(
      dataSource.getRepository(Transaction),
      dataSource.getRepository(BudgetCategory),
    );

    const [user] = await query<{ id: number }>(
      `INSERT INTO "bg_public"."users"
         ("name", "surname", "email", "password", "authProvider", "role",
          "isPremium", "createdAt", "updatedAt")
       VALUES ('Fixture', 'Deposit', $1, 'x', 'email', 'user', true, now(), now())
       RETURNING "id"`,
      [`deposit-fixture-${Date.now()}@example.test`],
    );
    userId = user.id;

    // 900 left because the original 100 deposit already left this card.
    const [card] = await query<{ id: number }>(
      `INSERT INTO "bg_public"."cards"
         ("name", "type", "last4", "balance", "creditLimit", "userId",
          "createdAt", "updatedAt")
       VALUES ('Cuenta', 'debit', '0001', 900, NULL, $1, now(), now())
       RETURNING "id"`,
      [userId],
    );
    cardId = card.id;

    const [created] = await query<{ id: number }>(
      `INSERT INTO "bg_public"."transactions"
         ("date", "description", "category", "amount", "cardId",
          "isSavingsDeposit", "userId", "createdAt", "updatedAt")
       VALUES (CURRENT_DATE, 'Aporte', 'Savings', -100, $1, true, $2, now(), now())
       RETURNING "id"`,
      [cardId, userId],
    );
    transactionId = created.id;
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      const steps = [
        `DELETE FROM "bg_public"."transactions" WHERE "userId" = $1`,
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

  it('charges the difference when the deposit grows and refunds when it shrinks', async () => {
    await repo.update(
      {
        id: transactionId,
        description: 'Aporte',
        category: 'Savings',
        amount: -150,
      },
      userId,
    );
    await expect(cardBalance()).resolves.toBe(850);
    await expect(rowAmount()).resolves.toBe(-150);

    await repo.update(
      {
        id: transactionId,
        description: 'Aporte',
        category: 'Savings',
        amount: -50,
      },
      userId,
    );
    // 850 plus the 100 given back.
    await expect(cardBalance()).resolves.toBe(950);
  });

  it('refuses an edit the account cannot cover and changes nothing', async () => {
    await expect(
      repo.update(
        {
          id: transactionId,
          description: 'Aporte',
          category: 'Savings',
          amount: -5000,
        },
        userId,
      ),
    ).rejects.toThrow('The selected account cannot cover this amount.');

    await expect(cardBalance()).resolves.toBe(950);
    await expect(rowAmount()).resolves.toBe(-50);
  });

  it('returns the money to the card when the deposit is deleted', async () => {
    await repo.delete(transactionId, userId);

    await expect(cardBalance()).resolves.toBe(1000);
    await expect(
      query(`SELECT 1 FROM "bg_public"."transactions" WHERE "id" = $1`, [
        transactionId,
      ]),
    ).resolves.toHaveLength(0);
  });
});
