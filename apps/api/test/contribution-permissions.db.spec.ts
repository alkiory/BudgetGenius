/**
 * RF-05 — a contribution belongs to the person who paid it. Nobody else edits
 * it: not a relative, not the budget's creator, not a stranger.
 *
 * Runs against a real Postgres because the rule is the WHERE clause of the
 * write, not a check in the service: the row scoped by owner is the one thing
 * that must not be forgotten when a new caller arrives.
 */
import { DataSource, EntityNotFoundError } from 'typeorm';
import * as path from 'path';
import { TransactionRepository } from '@adapters/dashboard/persistence/transaction.repository';
import { BudgetRepository } from '@adapters/dashboard/persistence/budget.repository';
import { Budget } from '@domain/dashboard/budget.entity';
import { BudgetCategory } from '@domain/dashboard/budget-category.entity';
import { Transaction } from '@domain/dashboard/transaction.entity';

const hasDatabase = Boolean(process.env.DB_HOST || process.env.DB_URL);
const describeDb = hasDatabase ? describe : describe.skip;

describeDb('Only the owner may edit a contribution', () => {
  let dataSource: DataSource;
  let transactions: TransactionRepository;
  let budgets: BudgetRepository;
  let ownerId: number;
  let memberId: number;
  let outsiderId: number;
  let categoryId: number;
  let ownerCardId: number;
  let memberCardId: number;
  let ownerTransactionId: number;
  let memberTransactionId: number;

  const query = <T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> => dataSource.query(sql, params);

  const newUser = async (label: string): Promise<number> => {
    const [row] = await query<{ id: number }>(
      `INSERT INTO "bg_public"."users"
         ("name", "surname", "email", "password", "authProvider", "role",
          "isPremium", "createdAt", "updatedAt")
       VALUES ($1, 'Permission', $1, 'x', 'email', 'user', true, now(), now())
       RETURNING "id"`,
      [`contribution-permission-${label}-${Date.now()}@example.test`],
    );
    return row.id;
  };

  const newCard = async (userId: number, name: string): Promise<number> => {
    const [row] = await query<{ id: number }>(
      `INSERT INTO "bg_public"."cards"
         ("name", "type", "last4", "balance", "creditLimit", "userId",
          "createdAt", "updatedAt")
       VALUES ($1, 'debit', '0004', 900, NULL, $2, now(), now())
       RETURNING "id"`,
      [name, userId],
    );
    return row.id;
  };

  const newContribution = async (
    userId: number,
    cardId: number,
    amount: number,
  ): Promise<number> => {
    const [row] = await query<{ id: number }>(
      `INSERT INTO "bg_public"."transactions"
         ("date", "description", "category", "amount", "cardId",
          "budgetCategoryId", "isSavingsDeposit", "userId",
          "createdAt", "updatedAt")
       VALUES (CURRENT_DATE, 'Aportación a Viaje', 'Transport', $1, $2, $3,
               false, $4, now(), now())
       RETURNING "id"`,
      [amount, cardId, categoryId, userId],
    );
    return row.id;
  };

  const cardBalance = async (cardId: number): Promise<number> => {
    const [row] = await query<{ balance: string }>(
      `SELECT "balance" FROM "bg_public"."cards" WHERE "id" = $1`,
      [cardId],
    );
    return Number(row.balance);
  };

  const rowAmount = async (transactionId: number): Promise<number> => {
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
    transactions = new TransactionRepository(
      dataSource.getRepository(Transaction),
      dataSource.getRepository(BudgetCategory),
    );
    budgets = new BudgetRepository(
      dataSource.getRepository(Budget),
      dataSource.getRepository(BudgetCategory),
      dataSource.getRepository(Transaction),
    );

    ownerId = await newUser('owner');
    memberId = await newUser('member');
    outsiderId = await newUser('outsider');

    const [budget] = await query<{ id: number }>(
      `INSERT INTO "bg_public"."budgets"
         ("name", "period", "startDate", "endDate", "type", "isShared",
          "totalAllocated", "totalSpent", "userId", "createdAt", "updatedAt")
       VALUES ('Viaje compartido', 'Monthly', CURRENT_DATE, CURRENT_DATE + 30,
               'spending', true, 1000, 0, $1, now(), now())
       RETURNING "id"`,
      [ownerId],
    );

    const [category] = await query<{ id: number }>(
      `INSERT INTO "bg_public"."budget_categories"
         ("name", "allocated", "manualSpent", "spent", "budgetId",
          "createdAt", "updatedAt")
       VALUES ('Transport', 600, 0, 0, $1, now(), now())
       RETURNING "id"`,
      [budget.id],
    );
    categoryId = category.id;

  });

  // Each test starts from the same two rows and two untouched cards, so the
  // suite passes in any order and an edit in one test cannot leak into the
  // next. The category belongs to the owner, but each row is paid from the
  // card of the person who wrote it.
  beforeEach(async () => {
    await query(`DELETE FROM "bg_public"."transactions" WHERE "userId" = ANY($1)`, [
      [ownerId, memberId],
    ]);
    await query(`DELETE FROM "bg_public"."cards" WHERE "userId" = ANY($1)`, [
      [ownerId, memberId],
    ]);

    ownerCardId = await newCard(ownerId, 'Cuenta del creador');
    memberCardId = await newCard(memberId, 'Cuenta del miembro');
    ownerTransactionId = await newContribution(ownerId, ownerCardId, -50);
    memberTransactionId = await newContribution(memberId, memberCardId, -40);
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      const userIds = [ownerId, memberId, outsiderId];
      const steps = [
        `DELETE FROM "bg_public"."transactions" WHERE "userId" = ANY($1)`,
        `DELETE FROM "bg_public"."budget_categories" WHERE "budgetId" IN
           (SELECT "id" FROM "bg_public"."budgets" WHERE "userId" = ANY($1))`,
        `DELETE FROM "bg_public"."budgets" WHERE "userId" = ANY($1)`,
        `DELETE FROM "bg_public"."cards" WHERE "userId" = ANY($1)`,
        `DELETE FROM "bg_public"."users" WHERE "id" = ANY($1)`,
      ];
      for (const sql of steps) {
        try {
          await query(sql, [userIds]);
        } catch {
          /* best-effort cleanup */
        }
      }
      await dataSource.destroy();
    }
  });

  it('lists only the caller rows of the shared category', async () => {
    const ownerRows = await budgets.findContributions(categoryId, ownerId);
    const memberRows = await budgets.findContributions(categoryId, memberId);

    expect(ownerRows.map((row) => row.id)).toEqual([ownerTransactionId]);
    expect(memberRows.map((row) => row.id)).toEqual([memberTransactionId]);
  });

  it('lets the member edit their own contribution', async () => {
    await expect(cardBalance(memberCardId)).resolves.toBe(900);

    await transactions.update(
      {
        id: memberTransactionId,
        description: 'Aportación a Viaje',
        category: 'Transport',
        amount: -60,
      },
      memberId,
    );

    await expect(rowAmount(memberTransactionId)).resolves.toBe(-60);
    // Only the 20 of difference leaves the card: the row started at -40.
    await expect(cardBalance(memberCardId)).resolves.toBe(880);
  });

  it('refuses a relative editing the row of another member', async () => {
    await expect(
      transactions.update(
        {
          id: memberTransactionId,
          description: 'Aportación a Viaje',
          category: 'Transport',
          amount: -10,
        },
        ownerId,
      ),
    ).rejects.toBeInstanceOf(EntityNotFoundError);

    // Nothing moved: not the row, not the card.
    await expect(rowAmount(memberTransactionId)).resolves.toBe(-40);
    await expect(cardBalance(memberCardId)).resolves.toBe(900);
  });

  it('refuses a member editing the row of the budget creator', async () => {
    await expect(
      transactions.update(
        {
          id: ownerTransactionId,
          description: 'Aportación a Viaje',
          category: 'Transport',
          amount: -999,
        },
        memberId,
      ),
    ).rejects.toBeInstanceOf(EntityNotFoundError);

    await expect(rowAmount(ownerTransactionId)).resolves.toBe(-50);
  });

  it('refuses a stranger editing a contribution of the shared budget', async () => {
    await expect(
      transactions.update(
        {
          id: memberTransactionId,
          description: 'Aportación a Viaje',
          category: 'Transport',
          amount: -5,
        },
        outsiderId,
      ),
    ).rejects.toBeInstanceOf(EntityNotFoundError);

    await expect(rowAmount(memberTransactionId)).resolves.toBe(-40);
    await expect(cardBalance(memberCardId)).resolves.toBe(900);
  });
});
