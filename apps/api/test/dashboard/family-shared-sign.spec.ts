/**
 * 18.1 — Two-account regression net for the shared ledger's sign.
 *
 * The report was: a member who shares transactions sees the other member's
 * income as an expense and their expense as income. Reading the code was not
 * enough to settle it (see docs/epica-18-fix-gastos-compartidos-y-ritmo-del-mes.md),
 * so this spec drives the real HTTP surface with two real accounts, a real
 * family membership and the real Postgres schema.
 *
 * Covered:
 *   - `/transactions` (unfiltered, `type=income`, `type=expense`)
 *   - `/dashboard/overview`
 *   - `/dashboard/recent-summary`
 *   - `/reports/overview`
 *   - same currency and different currency (A in USD, B in EUR)
 *   - `scope=group` reads the published rows; the personal panel stays free
 *     of the other account's ledger, which is why the family has its own panel
 *
 * `CurrencyService` is stubbed with a fixed 2:1 rate so the conversion path is
 * exercised deterministically; the assertion is about the sign surviving the
 * conversion, never about today's real exchange rate.
 */
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import request = require('supertest');
import { AppModule } from '../../src/app.module';
import { CurrencyService } from '../../src/infrastructure/currency/currency.service';

jest.setTimeout(90_000);

const EMAIL_A = 'sign-a-family@example.com';
const EMAIL_B = 'sign-b-family@example.com';
const PASSWORD = 'FamilySign_18.1!';

/** Deterministic USD→EUR (and EUR→USD) multiplier for the conversion case. */
const FIXED_RATE = 2;

type LedgerRow = {
  id: number;
  description: string;
  date?: string;
  category?: string;
  amount: number;
  owner?: { userId: number | null; name: string };
};

describe('Shared ledger keeps income and expense on the reported side (18.1)', () => {
  let app: INestApplication;
  let dataSource: DataSource;

  let userAId: number;
  let userBId: number;
  let tokenA: string;
  let tokenB: string;

  const server = () => app.getHttpServer();

  /** Removes the fixture accounts and everything a run may have written. */
  const cleanFixtures = async () => {
    const rows: Array<{ id: number }> = await dataSource.query(
      `SELECT "id" FROM "bg_public"."users" WHERE "email" = ANY($1::text[])`,
      [[EMAIL_A, EMAIL_B]],
    );
    const ids = rows.map((row) => Number(row.id));
    if (ids.length === 0) return;

    // The order follows the foreign keys: membership and invitations hang off
    // the group, the ledger and settings off the user.
    await dataSource.query(
      `DELETE FROM "bg_public"."group_invites" WHERE "groupId" IN (
         SELECT "id" FROM "bg_public"."groups" WHERE "ownerId" = ANY($1::int[])
       )`,
      [ids],
    );
    await dataSource.query(
      `DELETE FROM "bg_public"."group_members" WHERE "userId" = ANY($1::int[])`,
      [ids],
    );
    await dataSource.query(
      `DELETE FROM "bg_public"."groups" WHERE "ownerId" = ANY($1::int[])`,
      [ids],
    );
    await dataSource.query(
      `DELETE FROM "bg_public"."transactions" WHERE "userId" = ANY($1::int[])`,
      [ids],
    );
    await dataSource.query(
      `DELETE FROM "bg_public"."user_settings" WHERE "userId" = ANY($1::int[])`,
      [ids],
    );
    await dataSource.query(
      `DELETE FROM "bg_public"."users" WHERE "id" = ANY($1::int[])`,
      [ids],
    );
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      // AppModule's Firebase factory parses a real service-account key.
      .overrideProvider('FIREBASE_ADMIN')
      .useValue({})
      // The rate is synthetic on purpose: the test asserts the sign, not the
      // market. 2 keeps the arithmetic easy to read in the failure message.
      .overrideProvider(CurrencyService)
      .useValue({
        rate: async (from: string, to: string) =>
          from === to ? 1 : FIXED_RATE,
      })
      // The app throttles at 4 requests / 10 s. A two-account suite needs more
      // than that, and the limiter is unrelated to the sign contract under
      // test; the real storage stays in place, only the ceiling is raised.
      // (`THROTTLER_OPTIONS` is the module's public DI token.)
      .overrideProvider('THROTTLER:MODULE_OPTIONS')
      .useValue({
        throttlers: [{ ttl: 60_000, limit: 10_000 }],
        errorMessage: '',
      })
      .compile();

    app = moduleFixture.createNestApplication();
    dataSource = app.get(DataSource);
    await app.init();

    try {
      await cleanFixtures();
    } catch {
      // A fresh DB (or a missing legacy table) must not block the suite.
    }
  });

  afterAll(async () => {
    try {
      await cleanFixtures();
    } catch {
      /* best-effort cleanup */
    }
    await app.close();
  });

  it('Setup — two accounts, one family, both publish transactions', async () => {
    const signupA = await request(server())
      .post('/auth/signup')
      .send({
        name: 'Ana',
        surname: 'SignTest',
        email: EMAIL_A,
        password: PASSWORD,
        authProvider: 'email',
        role: 'user',
      })
      .expect(201);
    userAId = signupA.body.user.id;
    tokenA = signupA.body.accessToken;

    const signupB = await request(server())
      .post('/auth/signup')
      .send({
        name: 'Bruno',
        surname: 'SignTest',
        email: EMAIL_B,
        password: PASSWORD,
        authProvider: 'email',
        role: 'user',
      })
      .expect(201);
    userBId = signupB.body.user.id;
    tokenB = signupB.body.accessToken;

    expect(typeof userAId).toBe('number');
    expect(typeof userBId).toBe('number');

    // Both read and write in EUR first, so the shared case is a pure sign
    // check with no conversion in the way.
    await request(server())
      .patch('/user-settings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ currency: 'EUR', timezone: 'UTC' })
      .expect(200);
    await request(server())
      .patch('/user-settings')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ currency: 'EUR', timezone: 'UTC' })
      .expect(200);

    await request(server())
      .post('/groups')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Sign family' })
      .expect(201);

    const invite = await request(server())
      .post('/groups/invites')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(201);

    await request(server())
      .post('/groups/join')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        code: invite.body.code,
        sharesTransactions: true,
        sharesBudgets: false,
      })
      .expect(201);

    // A publishes the ledger; B's own flag only hides B's rows from A.
    await request(server())
      .patch('/groups/membership/sharing')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ transactions: true })
      .expect(200);
  });

  it('A records one income and one expense (EUR)', async () => {
    await request(server())
      .post('/transactions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        date: '2026-12-10',
        description: 'A-income-eur',
        category: 'Salary',
        amount: 100,
        isShared: true,
      })
      .expect(201);

    await request(server())
      .post('/transactions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        date: '2026-12-11',
        description: 'A-expense-eur',
        category: 'Food',
        amount: -40,
        isShared: true,
      })
      .expect(201);
  });

  it('same currency — B sees +100 as income and −40 as expense in the family panel', async () => {
    const response = await request(server())
      .get('/transactions?offset=0&limit=50&scope=group')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);

    const rows = response.body.transactions as LedgerRow[];
    const income = rows.find((row) => row.description === 'A-income-eur');
    const expense = rows.find((row) => row.description === 'A-expense-eur');

    expect(income?.amount).toBe(100);
    expect(expense?.amount).toBe(-40);
    // The family label says whose row it is, and keeps the numeric owner id
    // the client uses to tell its own rows apart.
    expect(income?.owner?.userId).toBe(userAId);
    expect(expense?.owner?.userId).toBe(userAId);
  });

  it('same currency — the type filter agrees with the stored sign', async () => {
    const income = await request(server())
      .get('/transactions?offset=0&limit=50&type=income&scope=group')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);
    const expense = await request(server())
      .get('/transactions?offset=0&limit=50&type=expense&scope=group')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);

    const incomeDescriptions = (income.body.transactions as LedgerRow[]).map(
      (row) => row.description,
    );
    const expenseDescriptions = (expense.body.transactions as LedgerRow[]).map(
      (row) => row.description,
    );

    expect(incomeDescriptions).toContain('A-income-eur');
    expect(incomeDescriptions).not.toContain('A-expense-eur');
    expect(expenseDescriptions).toContain('A-expense-eur');
    expect(expenseDescriptions).not.toContain('A-income-eur');
  });

  it('a member can open a shared budget and add an expense to it', async () => {
    // A publishes a budget with one category.
    const created = await request(server())
      .post('/budgets')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: `Shared family budget ${Date.now()}`,
        period: 'Monthly',
        startDate: '2027-03-01',
        endDate: '2027-03-31',
        totalAllocated: 100,
        isShared: true,
        categories: [{ budgetId: 0, name: 'Food', allocated: 100 }],
      })
      .expect(201);

    // B never switched their own "share my budgets" on, so reaching the
    // budget proves the per-item flag — not the old account switch — is what
    // the contribution path resolves.
    const list = await request(server())
      .get('/budgets?scope=group')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);

    const shared = (
      list.body as Array<{
        id: number;
        categories?: Array<{ id: number; manualSpent?: number }>;
      }>
    ).find((budget) => Number(budget.id) === Number(created.body.id));

    expect(shared?.categories?.length).toBeGreaterThan(0);
    const categoryId = shared!.categories![0].id;

    // RF-03: the contribution is paid from B's own account.
    const card = await request(server())
      .post('/cards')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ name: 'Cuenta B', type: 'debit', balance: 500 })
      .expect(201);

    await request(server())
      .put('/budgets/category')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ id: categoryId, manualSpent: 10, cardId: card.body.id })
      .expect(200);

    const cards = await request(server())
      .get('/cards')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);
    const paidFrom = (cards.body as Array<{ id: number; balance: number }>).find(
      (row) => Number(row.id) === Number(card.body.id),
    );
    expect(Number(paidFrom?.balance)).toBe(490);

    // The owner reads the contribution in their own list.
    const own = await request(server())
      .get('/budgets')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    const ownBudget = (
      own.body as Array<{
        id: number;
        categories?: Array<{
          id: number;
          manualSpent?: number;
          spent?: number;
        }>;
      }>
    ).find((budget) => Number(budget.id) === Number(created.body.id));

    const contributed = ownBudget?.categories?.find(
      (category) => Number(category.id) === Number(categoryId),
    );
    // RF-03: a member pays from their own account, so the growth arrives as a
    // linked movement (counted in `spent`) and the creator's manual baseline
    // stays as the creator set it.
    expect(Number(contributed?.manualSpent)).toBe(0);
    expect(Number(contributed?.spent)).toBeGreaterThanOrEqual(10);

    // The cases below read B's ledger and change B's currency, so drop the
    // row this one wrote; the account gets its 10 back.
    const ledger = await request(server())
      .get('/transactions?offset=0&limit=50')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);
    for (const row of ledger.body.transactions as Array<{ id: number }>) {
      await request(server())
        .delete(`/transactions/${row.id}`)
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(200);
    }
  });

  it('same currency — the family panel and the caller\'s own report agree with the signs', async () => {
    const overview = await request(server())
      .get('/dashboard/overview?start=2026-12-01&end=2026-12-31&scope=group')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);

    expect(overview.body.income).toBe(100);
    expect(overview.body.expenses).toBe(40);
    expect(overview.body.balance).toBe(60);

    const recent = await request(server())
      .get(
        '/dashboard/recent-summary?limit=50&start=2026-12-01&end=2026-12-31&scope=group',
      )
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);

    expect(recent.body.aggregate.income).toBe(100);
    expect(recent.body.aggregate.expense).toBe(40);
    expect(recent.body.aggregate.net).toBe(60);

    const recentIncome = (recent.body.transactions as LedgerRow[]).find(
      (row) => row.description === 'A-income-eur',
    );
    expect(recentIncome?.amount).toBe(100);

    // Informes keeps to the caller's own ledger: B owns nothing in December,
    // so their report is empty while the dashboard above was not.
    const reportsForB = await request(server())
      .get('/reports/overview?start=2026-12-01&end=2027-01-01')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);

    const decemberForB = (
      reportsForB.body as Array<{
        monthKey: string;
        income: number;
        expenses: number;
      }>
    ).find((row) => row.monthKey === '2026-12');
    expect(decemberForB?.income ?? 0).toBe(0);
    expect(decemberForB?.expenses ?? 0).toBe(0);

    const reportsForA = await request(server())
      .get('/reports/overview?start=2026-12-01&end=2027-01-01')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    const decemberForA = (
      reportsForA.body as Array<{
        monthKey: string;
        income: number;
        expenses: number;
      }>
    ).find((row) => row.monthKey === '2026-12');

    expect(decemberForA?.income).toBe(100);
    expect(decemberForA?.expenses).toBe(40);
  });

  it('different currency — B switches to USD (no history yet) and records the January pair', async () => {
    // The currency lock only lets an account without money change currency,
    // so the mixed-currency case is authored by the member who has not spent
    // anything yet. That is also the realistic order of events.
    await request(server())
      .patch('/user-settings')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ currency: 'USD' })
      .expect(200);

    await request(server())
      .post('/transactions')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        date: '2027-01-08',
        description: 'B-income-usd',
        category: 'Salary',
        amount: 100,
        isShared: true,
      })
      .expect(201);

    await request(server())
      .post('/transactions')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        date: '2027-01-09',
        description: 'B-expense-usd',
        category: 'Food',
        amount: -40,
        isShared: true,
      })
      .expect(201);
  });

  it('different currency — A sees USD amounts converted to EUR without a sign flip', async () => {
    const response = await request(server())
      .get('/transactions?offset=0&limit=50&scope=group')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    const rows = response.body.transactions as LedgerRow[];
    const income = rows.find((row) => row.description === 'B-income-usd');
    const expense = rows.find((row) => row.description === 'B-expense-usd');

    // USD → EUR at the fixed 2:1 rate: 100 → 200 and −40 → −80.
    expect(income?.amount).toBe(100 * FIXED_RATE);
    expect(expense?.amount).toBe(-40 * FIXED_RATE);

    const overview = await request(server())
      .get('/dashboard/overview?start=2027-01-01&end=2027-01-31&scope=group')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    expect(overview.body.income).toBe(100 * FIXED_RATE);
    expect(overview.body.expenses).toBe(40 * FIXED_RATE);
    expect(overview.body.balance).toBe(60 * FIXED_RATE);

    // The family panel converts B's dollars; Informes reports them in B's own
    // unit, and A's report stays empty for a month A did not write.
    const reportsForB = await request(server())
      .get('/reports/overview?start=2027-01-01&end=2027-02-01')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);

    const januaryForB = (
      reportsForB.body as Array<{
        monthKey: string;
        income: number;
        expenses: number;
      }>
    ).find((row) => row.monthKey === '2027-01');

    expect(januaryForB?.income).toBe(100);
    expect(januaryForB?.expenses).toBe(40);

    const reportsForA = await request(server())
      .get('/reports/overview?start=2027-01-01&end=2027-02-01')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    const januaryForA = (
      reportsForA.body as Array<{
        monthKey: string;
        income: number;
        expenses: number;
      }>
    ).find((row) => row.monthKey === '2027-01');

    expect(januaryForA?.income ?? 0).toBe(0);
    expect(januaryForA?.expenses ?? 0).toBe(0);

    // The author still reads their own numbers in their own unit and sign.
    const own = await request(server())
      .get('/transactions?offset=0&limit=50')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);

    const ownRows = own.body.transactions as LedgerRow[];
    expect(
      ownRows.find((row) => row.description === 'B-income-usd')?.amount,
    ).toBe(100);
    expect(
      ownRows.find((row) => row.description === 'B-expense-usd')?.amount,
    ).toBe(-40);
  });

  it('the personal panel never mixes the family ledger', async () => {
    const personal = await request(server())
      .get('/transactions?offset=0&limit=50')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    const descriptions = (personal.body.transactions as LedgerRow[]).map(
      (row) => row.description,
    );
    // A's own rows are there; B's January rows are not, shared or not. This
    // is the behaviour the family panel exists to add back deliberately.
    expect(descriptions).toContain('A-income-eur');
    expect(descriptions).not.toContain('B-income-usd');
    expect(descriptions).not.toContain('B-expense-usd');

    const overview = await request(server())
      .get('/dashboard/overview?start=2027-01-01&end=2027-01-31')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    expect(overview.body.income).toBe(0);
    expect(overview.body.expenses).toBe(0);
  });

  it('a row its owner stops sharing leaves the family panel', async () => {
    const own = await request(server())
      .get('/transactions?offset=0&limit=50')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);
    const sharedRows = (own.body.transactions as LedgerRow[]).filter((row) =>
      row.description.startsWith('B-'),
    );

    for (const row of sharedRows) {
      await request(server())
        .put('/transactions')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({
          id: row.id,
          date: row.date,
          description: row.description,
          category: row.category,
          amount: row.amount,
          isShared: false,
        })
        .expect(200);
    }

    const group = await request(server())
      .get('/transactions?offset=0&limit=50&scope=group')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    const descriptions = (group.body.transactions as LedgerRow[]).map(
      (row) => row.description,
    );
    expect(descriptions).not.toContain('B-income-usd');
    expect(descriptions).not.toContain('B-expense-usd');
    // A's own shared December rows are untouched by B's choice.
    expect(descriptions).toContain('A-income-eur');

    const overview = await request(server())
      .get('/dashboard/overview?start=2027-01-01&end=2027-01-31&scope=group')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    expect(overview.body.income).toBe(0);
    expect(overview.body.expenses).toBe(0);
  });

  it('the reader’s own rows keep their sign too', async () => {
    await request(server())
      .post('/transactions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        date: '2027-02-12',
        description: 'A-income-feb',
        category: 'Salary',
        amount: 70,
      })
      .expect(201);

    await request(server())
      .post('/transactions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        date: '2027-02-13',
        description: 'A-expense-feb',
        category: 'Food',
        amount: -15,
      })
      .expect(201);

    const response = await request(server())
      .get('/transactions?offset=0&limit=50')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    const rows = response.body.transactions as LedgerRow[];
    expect(rows.find((row) => row.description === 'A-income-feb')?.amount).toBe(
      70,
    );
    expect(
      rows.find((row) => row.description === 'A-expense-feb')?.amount,
    ).toBe(-15);
  });
});
