/**
 * 4.5 — end-to-end check of the automation against a real Postgres database.
 *
 * The unit spec drives the sweep with a fake repository, which proves the
 * loop but not the SQL. This suite creates a fixture owner with two cards and
 * four schedules in the dev database, then runs the real repository:
 *
 *   • a payment the debit card cannot cover fails and moves no money;
 *   • once the payroll lands, the same occurrence is retried and paid — the
 *     failed run is promoted instead of blocking the day forever;
 *   • a credit card blocked by its line goes through after the line grows;
 *   • a weekly schedule late by two weeks catches up every missed week;
 *   • a later sweep changes nothing (no duplicates, no second charge).
 *
 * Every row is owned by one throwaway user, deleted in `afterAll`; the account
 * is the boundary, not a separate database.
 */
import { DataSource } from 'typeorm';
import * as path from 'path';
import { ScheduledPaymentRepository } from '@adapters/payments/persistence/scheduled-payment.repository';
import { ScheduledPaymentAutomationService } from '@application/payments/scheduled-payment-automation.service';
import { Card } from '@domain/card/card.entity';
import { ScheduledPaymentRun } from '@domain/payment/scheduled-payment-run.entity';
import { ScheduledPayment } from '@domain/payment/scheduled-payment.entity';

const hasDatabase = Boolean(process.env.DB_HOST || process.env.DB_URL);
const describeDb = hasDatabase ? describe : describe.skip;

const isoDay = (offsetDays: number): string => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
};

describeDb('Scheduled payment automation (database)', () => {
  let dataSource: DataSource;
  let repo: ScheduledPaymentRepository;
  let service: ScheduledPaymentAutomationService;

  let userId: number;
  let debitCardId: number;
  let creditCardId: number;
  let rentId: number;
  let payrollId: number;
  let gymId: number;
  let creditPurchaseId: number;

  const today = isoDay(0);

  const query = <T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> => dataSource.query(sql, params);

  const cardBalance = async (id: number): Promise<number> => {
    const [row] = await query<{ balance: string }>(
      `SELECT "balance" FROM "bg_public"."cards" WHERE "id" = $1`,
      [id],
    );
    return Number(row.balance);
  };

  const transactionsFor = async (scheduleId: number): Promise<number> => {
    const [row] = await query<{ count: number }>(
      `SELECT count(*)::int AS count FROM "bg_public"."transactions"
        WHERE "scheduledPaymentId" = $1`,
      [scheduleId],
    );
    return Number(row.count);
  };

  const runsFor = async (
    scheduleId: number,
  ): Promise<
    Array<{
      occurrenceDate: string;
      status: string;
      reason: string | null;
      amount: string;
      createdAt: string;
      lastAttemptAt: string;
    }>
  > =>
    query(
      `SELECT "occurrenceDate"::text AS "occurrenceDate", "status", "reason",
              "amount", "createdAt"::text AS "createdAt",
              "lastAttemptAt"::text AS "lastAttemptAt"
         FROM "bg_public"."scheduled_payment_runs"
        WHERE "scheduledPaymentId" = $1
        ORDER BY "occurrenceDate" ASC`,
      [scheduleId],
    );

  /** Moves the last failure to yesterday, as if a day had passed. */
  const backdateFailure = (scheduleId: number) =>
    query(
      `UPDATE "bg_public"."scheduled_payment_runs"
          SET "lastAttemptAt" = "lastAttemptAt" - interval '1 day'
        WHERE "scheduledPaymentId" = $1 AND "status" = 'failed'`,
      [scheduleId],
    );

  const insertDueSchedule = async (values: {
    name: string;
    direction: 'expense' | 'income';
    amount: number;
    cardId: number | null;
    active?: boolean;
    /** Days from the UTC day; -1 means yesterday, the usual case. */
    dueOffset?: number;
  }): Promise<number> => {
    const [row] = await query<{ id: number }>(
      `INSERT INTO "bg_public"."scheduled_payments"
         ("userId", "name", "direction", "amount", "category", "frequency",
          "nextDueDate", "cardId", "active", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, 'Other', 'monthly', $5::date, $6, $7, now(), now())
       RETURNING "id"`,
      [
        userId,
        values.name,
        values.direction,
        values.amount,
        isoDay(values.dueOffset ?? -1),
        values.cardId,
        values.active ?? true,
      ],
    );
    return row.id;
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

    repo = new ScheduledPaymentRepository(
      dataSource.getRepository(ScheduledPayment),
      dataSource.getRepository(Card),
      dataSource.getRepository(ScheduledPaymentRun),
    );
    service = new ScheduledPaymentAutomationService(repo);

    const [user] = await query<{ id: number }>(
      `INSERT INTO "bg_public"."users"
         ("name", "surname", "email", "password", "authProvider", "role",
          "isPremium", "createdAt", "updatedAt")
       VALUES ('Fixture', 'Automation', $1, 'x', 'email', 'user', true, now(), now())
       RETURNING "id"`,
      [`automation-fixture-${Date.now()}@example.test`],
    );
    userId = user.id;

    const [debit] = await query<{ id: number }>(
      `INSERT INTO "bg_public"."cards"
         ("name", "type", "last4", "balance", "creditLimit", "userId",
          "createdAt", "updatedAt")
       VALUES ('Cuenta', 'debit', '0001', 100, NULL, $1, now(), now())
       RETURNING "id"`,
      [userId],
    );
    debitCardId = debit.id;

    const [credit] = await query<{ id: number }>(
      `INSERT INTO "bg_public"."cards"
         ("name", "type", "last4", "balance", "creditLimit", "userId",
          "createdAt", "updatedAt")
       VALUES ('Visa', 'credit', '0002', 400, 500, $1, now(), now())
       RETURNING "id"`,
      [userId],
    );
    creditCardId = credit.id;

    const insertSchedule = async (values: {
      name: string;
      direction: 'expense' | 'income';
      amount: number;
      frequency: 'weekly' | 'monthly';
      nextDueDate: string;
      cardId: number | null;
    }): Promise<number> => {
      const [row] = await query<{ id: number }>(
        `INSERT INTO "bg_public"."scheduled_payments"
           ("userId", "name", "direction", "amount", "category", "frequency",
            "nextDueDate", "cardId", "active", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, 'Other', $5, $6::date, $7, true, now(), now())
         RETURNING "id"`,
        [
          userId,
          values.name,
          values.direction,
          values.amount,
          values.frequency,
          values.nextDueDate,
          values.cardId,
        ],
      );
      return row.id;
    };

    // The debit card holds 100: this one cannot be covered at first.
    rentId = await insertSchedule({
      name: 'Alquiler',
      direction: 'expense',
      amount: 550,
      frequency: 'monthly',
      nextDueDate: isoDay(-1),
      cardId: debitCardId,
    });
    // Lands on the same day, so the retry can be observed in the next sweep.
    payrollId = await insertSchedule({
      name: 'Nómina',
      direction: 'income',
      amount: 2400,
      frequency: 'monthly',
      nextDueDate: isoDay(-1),
      cardId: debitCardId,
    });
    // Late by two weeks: two missed weeks plus today's.
    gymId = await insertSchedule({
      name: 'Gym',
      direction: 'expense',
      amount: 20,
      frequency: 'weekly',
      nextDueDate: isoDay(-15),
      cardId: null,
    });
    // Credit card with 100 of line left: 150 does not fit until the limit grows.
    creditPurchaseId = await insertSchedule({
      name: 'Compra',
      direction: 'expense',
      amount: 150,
      frequency: 'monthly',
      nextDueDate: isoDay(-2),
      cardId: creditCardId,
    });
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      // `transactions.userId` has no cascade, so the rows this suite wrote are
      // removed children-first. Each step is best effort: a failure must not
      // hide the test result, and the fixture email is random per run.
      const steps = [
        `DELETE FROM "bg_public"."transactions" WHERE "userId" = $1`,
        `DELETE FROM "bg_public"."scheduled_payment_runs" WHERE "userId" = $1`,
        `DELETE FROM "bg_public"."scheduled_payments" WHERE "userId" = $1`,
        `DELETE FROM "bg_public"."cards" WHERE "userId" = $1`,
        `DELETE FROM "bg_public"."user_settings" WHERE "userId" = $1`,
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

  it('fails a payment the debit card cannot cover without moving money', async () => {
    await service.runDue(today);

    const runs = await runsFor(rentId);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      occurrenceDate: isoDay(-1),
      status: 'failed',
      reason: 'insufficient_funds',
    });
    // Amount is stored as numeric text.
    expect(Number(runs[0].amount)).toBe(550);

    await expect(transactionsFor(rentId)).resolves.toBe(0);
    // Only the payroll landed on the debit card: 100 + 2400.
    await expect(cardBalance(debitCardId)).resolves.toBe(2500);
  });

  it('pays the collection and writes its ledger row', async () => {
    const runs = await runsFor(payrollId);

    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ status: 'paid', reason: null });
    await expect(transactionsFor(payrollId)).resolves.toBe(1);

    const [row] = await query<{ amount: string; date: string }>(
      `SELECT "amount", "date"::text AS "date"
         FROM "bg_public"."transactions"
        WHERE "scheduledPaymentId" = $1`,
      [payrollId],
    );
    expect(Number(row.amount)).toBe(2400);
    expect(row.date).toBe(isoDay(-1));
  });

  it('keeps a credit card payment out when it would pass the limit', async () => {
    const runs = await runsFor(creditPurchaseId);

    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      status: 'failed',
      reason: 'insufficient_funds',
    });
    await expect(transactionsFor(creditPurchaseId)).resolves.toBe(0);
    await expect(cardBalance(creditCardId)).resolves.toBe(400);
  });

  it('catches up every missed week of a late schedule', async () => {
    const runs = await runsFor(gymId);

    expect(runs.map((run) => run.occurrenceDate)).toEqual([
      isoDay(-15),
      isoDay(-8),
      isoDay(-1),
    ]);
    expect(runs.every((run) => run.status === 'paid')).toBe(true);
    await expect(transactionsFor(gymId)).resolves.toBe(3);
  });

  it('does not retry a failed occurrence again on the same day', async () => {
    // The payroll already landed, so a retry now would go through. The extra
    // sweep must not try: one attempt per occurrence per day.
    const before = await runsFor(rentId);
    const summary = await service.runDue(today);

    expect(summary).toMatchObject({ paid: 0, failed: 0 });
    expect(summary.skipped).toBeGreaterThanOrEqual(1);

    const after = await runsFor(rentId);
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({
      status: 'failed',
      reason: 'insufficient_funds',
    });
    // Nothing was rewritten: the same failure row stays untouched.
    expect(after[0].lastAttemptAt).toBe(before[0].lastAttemptAt);
    expect(after[0].createdAt).toBe(before[0].createdAt);
    await expect(transactionsFor(rentId)).resolves.toBe(0);
    await expect(cardBalance(debitCardId)).resolves.toBe(2500);
  });

  it('retries the failed occurrence the next day', async () => {
    await backdateFailure(rentId);

    const summary = await service.runDue(today);

    const runs = await runsFor(rentId);
    // Same day, same row: promoted from failed to paid, not duplicated.
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      occurrenceDate: isoDay(-1),
      status: 'paid',
      reason: null,
    });
    expect(summary.paid).toBeGreaterThanOrEqual(1);
    await expect(transactionsFor(rentId)).resolves.toBe(1);
    // 2500 - 550. A debit expense lowers the available money.
    await expect(cardBalance(debitCardId)).resolves.toBe(1950);
  });

  it('retries the credit payment after the line grows and raises the debt', async () => {
    await backdateFailure(creditPurchaseId);
    await query(
      `UPDATE "bg_public"."cards" SET "creditLimit" = 600 WHERE "id" = $1`,
      [creditCardId],
    );

    await service.runDue(today);

    const runs = await runsFor(creditPurchaseId);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ status: 'paid', reason: null });
    await expect(transactionsFor(creditPurchaseId)).resolves.toBe(1);
    // 400 of debt + 150. A credit expense raises the debt.
    await expect(cardBalance(creditCardId)).resolves.toBe(550);
  });

  it('does nothing on a later sweep: no duplicate charge and no new run', async () => {
    const summary = await service.runDue(today);

    expect(summary).toEqual({ paid: 0, failed: 0, skipped: 0, busy: false });
    await expect(transactionsFor(rentId)).resolves.toBe(1);
    await expect(transactionsFor(payrollId)).resolves.toBe(1);
    await expect(transactionsFor(gymId)).resolves.toBe(3);
    await expect(runsFor(rentId)).resolves.toHaveLength(1);
    await expect(cardBalance(debitCardId)).resolves.toBe(1950);
  });

  it('reports the failed run on the schedule list until it is retried', async () => {
    // Insert a new schedule that cannot be covered and sweep it.
    const [blocked] = await query<{ id: number }>(
      `INSERT INTO "bg_public"."scheduled_payments"
         ("userId", "name", "direction", "amount", "category", "frequency",
          "nextDueDate", "cardId", "active", "createdAt", "updatedAt")
       VALUES ($1, 'Seguro', 'expense', 5000, 'Other', 'monthly',
               $2::date, $3, true, now(), now())
       RETURNING "id"`,
      [userId, isoDay(-1), debitCardId],
    );

    await service.runDue(today);

    const listed = await repo.findByUser(userId);
    const schedule = listed.find((item) => item.id === blocked.id);
    expect(schedule?.lastRun).toEqual({
      occurrenceDate: isoDay(-1),
      status: 'failed',
      reason: 'insufficient_funds',
    });
    // The schedules that went through keep their paid run visible too.
    const gym = listed.find((item) => item.id === gymId);
    expect(gym?.lastRun?.status).toBe('paid');
  });

  it('leaves a paused schedule alone and pays a credit collection by lowering the debt', async () => {
    // Reuses the credit card of the fixture: the database caps how many cards
    // one account can hold.
    const pausedId = await insertDueSchedule({
      name: 'Pausada',
      direction: 'expense',
      amount: 60,
      cardId: creditCardId,
      active: false,
    });
    const collectionId = await insertDueSchedule({
      name: 'Devolución',
      direction: 'income',
      amount: 100,
      cardId: creditCardId,
    });

    await service.runDue(today);

    await expect(runsFor(pausedId)).resolves.toHaveLength(0);
    await expect(transactionsFor(pausedId)).resolves.toBe(0);

    const runs = await runsFor(collectionId);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ status: 'paid', reason: null });
    // 550 of debt minus 100: a collection on a credit card pays it down.
    await expect(cardBalance(creditCardId)).resolves.toBe(450);
  });

  it('charges a due occurrence once when two workers race for it', async () => {
    const scheduleId = await insertDueSchedule({
      name: 'Carrera',
      direction: 'expense',
      amount: 25,
      cardId: debitCardId,
    });

    const results = await Promise.all([
      repo.executeDueOccurrence({ userId, paymentId: scheduleId, today }),
      repo.executeDueOccurrence({ userId, paymentId: scheduleId, today }),
    ]);

    expect(results.filter((item) => item.status === 'paid')).toHaveLength(1);
    await expect(transactionsFor(scheduleId)).resolves.toBe(1);
    await expect(runsFor(scheduleId)).resolves.toHaveLength(1);
    // 1950 left on the debit card minus one charge of 25.
    await expect(cardBalance(debitCardId)).resolves.toBe(1925);
  });

  it('clears the failed flag when the owner pays that day by hand', async () => {
    const scheduleId = await insertDueSchedule({
      name: 'Manual',
      direction: 'expense',
      amount: 5000,
      cardId: debitCardId,
    });

    await service.runDue(today);
    const [failed] = await runsFor(scheduleId);
    expect(failed).toMatchObject({ status: 'failed' });

    // The owner pays it by hand: no funds check on this path, by design.
    await repo.payOccurrence({
      userId,
      paymentId: scheduleId,
      occurrenceDate: isoDay(-1),
    });

    const runs = await runsFor(scheduleId);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ status: 'paid', reason: null });

    const listed = await repo.findByUser(userId);
    expect(listed.find((item) => item.id === scheduleId)?.lastRun?.status).toBe(
      'paid',
    );
  });

  it('decides the day with the timezone of the owner instead of UTC', async () => {
    // Kiritimati is UTC+14: at 23:30 UTC its calendar already shows tomorrow.
    const lateUtc = new Date();
    lateUtc.setUTCHours(23, 30, 0, 0);
    await query(
      `INSERT INTO "bg_public"."user_settings"
         ("userId", "timezone", "currency", "locale", "createdAt", "updatedAt")
       VALUES ($1, 'Pacific/Kiritimati', 'EUR', 'en-US', now(), now())`,
      [userId],
    );

    const tomorrowId = await insertDueSchedule({
      name: 'Mañana local',
      direction: 'income',
      amount: 10,
      cardId: creditCardId,
      dueOffset: 1,
    });
    const dayAfterId = await insertDueSchedule({
      name: 'Pasado local',
      direction: 'income',
      amount: 10,
      cardId: creditCardId,
      dueOffset: 2,
    });

    await service.runDue(undefined, lateUtc);

    // The owner's day is isoDay(1), so the occurrence due that day runs now…
    const runs = await runsFor(tomorrowId);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ status: 'paid' });
    // …and the one due the day after is still one local day away.
    await expect(runsFor(dayAfterId)).resolves.toHaveLength(0);
    await expect(transactionsFor(dayAfterId)).resolves.toBe(0);
  });
});
