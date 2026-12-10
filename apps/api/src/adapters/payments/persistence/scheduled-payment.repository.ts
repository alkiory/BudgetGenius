import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { Card } from '@domain/card/card.entity';
import {
  advanceDueDate,
  ScheduledPayment,
} from '@domain/payment/scheduled-payment.entity';
import {
  insufficientFunds,
  ScheduledPaymentRun,
} from '@domain/payment/scheduled-payment-run.entity';

const roundMoney = (value: number): number => Number(Number(value).toFixed(2));

/** Outcome of paying an occurrence; `stale` means the day already moved on. */
export type PayOccurrenceResult =
  | { status: 'paid'; payment: ScheduledPayment; card: Card | null }
  | { status: 'stale'; payment: ScheduledPayment };

/**
 * A schedule the sweep still has to visit, with its owner and the zone that
 * decides which calendar day counts as "today" for that owner.
 */
export type DueSchedule = {
  id: number;
  userId: number;
  timezone: string | null;
};

/** Outcome of one automated occurrence. */
export type DueOccurrenceResult =
  | { status: 'paid'; occurrenceDate: string }
  | { status: 'failed'; occurrenceDate: string; reason: 'insufficient_funds' }
  | {
      status: 'skipped';
      reason: 'inactive' | 'not_due' | 'already_ran';
    };

/**
 * Every query carries the owner id, so a guessed id cannot read, edit or
 * charge someone else's schedule or card.
 */
@Injectable()
export class ScheduledPaymentRepository {
  constructor(
    @InjectRepository(ScheduledPayment)
    private readonly repo: Repository<ScheduledPayment>,
    @InjectRepository(Card)
    private readonly cards: Repository<Card>,
    @InjectRepository(ScheduledPaymentRun)
    private readonly runs: Repository<ScheduledPaymentRun>,
  ) {}

  /**
   * Schedules of one account, each carrying its latest automation run so the
   * app can explain a failed occurrence without a second request.
   */
  async findByUser(userId: number): Promise<ScheduledPayment[]> {
    const items = await this.repo.find({
      where: { user: { id: userId } },
      relations: { card: true },
      order: { nextDueDate: 'ASC', id: 'ASC' },
    });
    if (items.length === 0) {
      return items;
    }

    const latest: Array<{
      scheduledPaymentId: number;
      occurrenceDate: string;
      status: 'paid' | 'failed';
      reason: 'insufficient_funds' | null;
    }> = await this.runs.query(
      `SELECT DISTINCT ON ("scheduledPaymentId")
              "scheduledPaymentId",
              "occurrenceDate"::text AS "occurrenceDate",
              "status",
              "reason"
         FROM "bg_public"."scheduled_payment_runs"
        WHERE "userId" = $1 AND "scheduledPaymentId" IS NOT NULL
        ORDER BY "scheduledPaymentId", "occurrenceDate" DESC, "id" DESC`,
      [userId],
    );

    const bySchedule = new Map(
      latest.map((run) => [run.scheduledPaymentId, run]),
    );
    return items.map((item) => {
      const run = bySchedule.get(item.id);
      item.lastRun = run
        ? {
            occurrenceDate: run.occurrenceDate,
            status: run.status,
            reason: run.reason,
          }
        : null;
      return item;
    });
  }

  findById(id: number, userId: number): Promise<ScheduledPayment | null> {
    return this.repo.findOne({
      where: { id, user: { id: userId } },
      relations: { card: true },
    });
  }

  create(payment: Partial<ScheduledPayment>): Promise<ScheduledPayment> {
    return this.repo.save(this.repo.create(payment));
  }

  update(payment: Partial<ScheduledPayment>): Promise<ScheduledPayment> {
    return this.repo.save(payment);
  }

  async delete(id: number, userId: number): Promise<void> {
    await this.repo.delete({ id, user: { id: userId } });
  }

  findCard(id: number, userId: number): Promise<Card | null> {
    return this.cards.findOne({ where: { id, user: { id: userId } } });
  }

  saveCard(card: Card): Promise<Card> {
    return this.cards.save(card);
  }

  /**
   * Active schedules that may be due, each with its owner's timezone.
   *
   * `utcToday` is only a coarse filter: a calendar day in any zone is at most
   * one day ahead of the UTC day, so the query takes everything up to
   * `utcToday + 1` and the sweep decides the real day per owner. Comparing
   * against `utcToday` alone would charge a user west of UTC a day early and
   * leave a user far east waiting hours longer than needed.
   */
  findDue(utcToday: string, limit: number): Promise<DueSchedule[]> {
    return this.repo.query(
      `SELECT s."id", s."userId", us."timezone"
         FROM "bg_public"."scheduled_payments" s
         LEFT JOIN "bg_public"."user_settings" us
                ON us."userId" = s."userId"
        WHERE s."active" = true AND s."nextDueDate" <= $1::date + 1
        ORDER BY s."nextDueDate" ASC, s."id" ASC
        LIMIT $2`,
      [utcToday, limit],
    );
  }

  /**
   * 4.4 — executes the pending occurrence: writes its ledger row, applies the
   * amount to the linked card and rolls the schedule forward, all inside one
   * transaction.
   *
   * The schedule row is locked first, so two taps cannot both pay. The caller
   * forwards the occurrence it saw on screen (required); if the stored day
   * already moved on, nothing is written and `stale` lets the service answer
   * 409 instead of silently paying the next month. The partial unique index on
   * `(scheduledPaymentId, date)` backs that up at the database level.
   *
   * Budget attribution mirrors the transaction form: only expenses link, and
   * only to the most specific spending category with the same name.
   */
  async payOccurrence({
    userId,
    paymentId,
    occurrenceDate,
  }: {
    userId: number;
    paymentId: number;
    occurrenceDate: string;
  }): Promise<PayOccurrenceResult | null> {
    return this.repo.manager.transaction(async (manager) => {
      const payments = manager.getRepository(ScheduledPayment);
      const payment = await payments.findOne({
        where: { id: paymentId, user: { id: userId } },
        lock: { mode: 'pessimistic_write' },
      });
      if (!payment) {
        return null;
      }

      const occurrence = payment.nextDueDate;
      if (occurrenceDate !== occurrence) {
        return { status: 'stale', payment };
      }

      const now = new Date();
      const transactionId = await this.writeLedgerRow(manager, {
        payment,
        userId,
        occurrence,
        now,
      });
      await this.applyToCard(manager, { payment, userId, now });
      // The manual path writes its run too: paying by hand a day the sweep had
      // marked as failed clears that flag instead of leaving a stale warning.
      await this.recordPaidRun(manager, {
        userId,
        payment,
        occurrence,
        now,
        transactionId,
      });

      payment.nextDueDate = advanceDueDate(
        payment.nextDueDate,
        payment.frequency,
      );
      payment.updatedAt = now;
      const updated = await payments.save(payment);
      const card = payment.cardId
        ? await manager.getRepository(Card).findOne({
            where: { id: payment.cardId, user: { id: userId } },
          })
        : null;
      updated.card = card ?? null;

      return { status: 'paid', payment: updated, card };
    });
  }

  /**
   * 4.5 — one automated occurrence, claimed before anything is written.
   *
   * The run row is inserted with `ON CONFLICT DO NOTHING`: the unique index on
   * (scheduledPaymentId, occurrenceDate) decides which worker owns the day, so
   * two API instances sweeping at once cannot charge twice. A payment that
   * cannot be covered leaves a `failed` row, keeps its due date and writes no
   * ledger row, so the owner sees it again instead of losing the occurrence.
   */
  async executeDueOccurrence({
    userId,
    paymentId,
    today,
  }: {
    userId: number;
    paymentId: number;
    today: string;
  }): Promise<DueOccurrenceResult> {
    return this.repo.manager.transaction(async (manager) => {
      const payments = manager.getRepository(ScheduledPayment);
      const payment = await payments.findOne({
        where: { id: paymentId, user: { id: userId } },
        lock: { mode: 'pessimistic_write' },
      });
      if (!payment || !payment.active) {
        return { status: 'skipped' as const, reason: 'inactive' as const };
      }

      const occurrence = payment.nextDueDate;
      if (occurrence > today) {
        return { status: 'skipped' as const, reason: 'not_due' as const };
      }

      const now = new Date();
      const card = payment.cardId
        ? await this.lockCard(manager, payment.cardId, userId)
        : null;
      const failed = insufficientFunds(payment, card);
      // One upsert per outcome decides the day by itself: a paid row is never
      // claimed again, and a failed row is only claimed once `lastAttemptAt`
      // moved to an earlier day (the once-a-day rule). No row back means this
      // sweep has nothing new to do.
      const runValues = [
        userId,
        payment.id,
        occurrence,
        roundMoney(payment.amount),
        payment.cardId ?? null,
        now,
        now,
        today,
      ];

      if (failed) {
        const [failedRun]: Array<{ id: number }> = await manager.query(
          `INSERT INTO "bg_public"."scheduled_payment_runs"
             ("userId", "scheduledPaymentId", "occurrenceDate", "amount",
              "cardId", "status", "reason", "transactionId", "createdAt",
              "lastAttemptAt")
           VALUES ($1, $2, $3::date, $4, $5, 'failed', 'insufficient_funds', NULL, $6, $7)
           ON CONFLICT ("scheduledPaymentId", "occurrenceDate") DO UPDATE
             SET "amount" = EXCLUDED."amount",
                 "cardId" = EXCLUDED."cardId",
                 "reason" = EXCLUDED."reason",
                 "lastAttemptAt" = EXCLUDED."lastAttemptAt"
             WHERE "scheduled_payment_runs"."status" = 'failed'
               AND "scheduled_payment_runs"."lastAttemptAt"::date < $8::date
           RETURNING "id"`,
          runValues,
        );
        if (!failedRun) {
          return { status: 'skipped' as const, reason: 'already_ran' as const };
        }
        return {
          status: 'failed' as const,
          occurrenceDate: occurrence,
          reason: 'insufficient_funds' as const,
        };
      }

      const [claim]: Array<{ id: number }> = await manager.query(
        `INSERT INTO "bg_public"."scheduled_payment_runs"
           ("userId", "scheduledPaymentId", "occurrenceDate", "amount",
            "cardId", "status", "reason", "transactionId", "createdAt",
            "lastAttemptAt")
         VALUES ($1, $2, $3::date, $4, $5, 'paid', NULL, NULL, $6, $7)
         ON CONFLICT ("scheduledPaymentId", "occurrenceDate") DO UPDATE
           SET "status" = 'paid',
               "reason" = NULL,
               "transactionId" = NULL,
               "amount" = EXCLUDED."amount",
               "cardId" = EXCLUDED."cardId",
               "lastAttemptAt" = EXCLUDED."lastAttemptAt"
           WHERE "scheduled_payment_runs"."status" = 'failed'
             AND "scheduled_payment_runs"."lastAttemptAt"::date < $8::date
         RETURNING "id"`,
        runValues,
      );
      if (!claim) {
        return { status: 'skipped' as const, reason: 'already_ran' as const };
      }

      const transactionId = await this.writeLedgerRow(manager, {
        payment,
        userId,
        occurrence,
        now,
      });
      if (card) {
        await this.applyToCard(manager, { payment, userId, now });
      }

      payment.nextDueDate = advanceDueDate(
        payment.nextDueDate,
        payment.frequency,
      );
      payment.updatedAt = now;
      await payments.save(payment);

      await manager.query(
        `UPDATE "bg_public"."scheduled_payment_runs"
            SET "transactionId" = $1
          WHERE "id" = $2`,
        [transactionId, claim.id],
      );

      return { status: 'paid' as const, occurrenceDate: occurrence };
    });
  }

  /** Marks the occurrence as paid, whatever the previous run said. */
  private recordPaidRun(
    manager: EntityManager,
    {
      userId,
      payment,
      occurrence,
      now,
      transactionId,
    }: {
      userId: number;
      payment: ScheduledPayment;
      occurrence: string;
      now: Date;
      transactionId: number;
    },
  ): Promise<unknown> {
    return manager.query(
      `INSERT INTO "bg_public"."scheduled_payment_runs"
         ("userId", "scheduledPaymentId", "occurrenceDate", "amount",
          "cardId", "status", "reason", "transactionId", "createdAt",
          "lastAttemptAt")
       VALUES ($1, $2, $3::date, $4, $5, 'paid', NULL, $6, $7, $8)
       ON CONFLICT ("scheduledPaymentId", "occurrenceDate") DO UPDATE
         SET "status" = 'paid',
             "reason" = NULL,
             "transactionId" = EXCLUDED."transactionId",
             "amount" = EXCLUDED."amount",
             "cardId" = EXCLUDED."cardId",
             "lastAttemptAt" = EXCLUDED."lastAttemptAt"`,
      [
        userId,
        payment.id,
        occurrence,
        roundMoney(payment.amount),
        payment.cardId ?? null,
        transactionId,
        now,
        now,
      ],
    );
  }

  /** Ledger row for the occurrence, plus its budget attribution. */
  private async writeLedgerRow(
    manager: EntityManager,
    {
      payment,
      userId,
      occurrence,
      now,
    }: {
      payment: ScheduledPayment;
      userId: number;
      occurrence: string;
      now: Date;
    },
  ): Promise<number> {
    const signedAmount =
      payment.direction === 'expense' ? -payment.amount : payment.amount;
    const [row]: Array<{ id: number }> = await manager.query(
      `INSERT INTO "bg_public"."transactions"
         ("date", "description", "category", "amount", "recurrence",
          "isSavingsDeposit", "scheduledPaymentId", "userId",
          "createdAt", "updatedAt")
       VALUES ($1::date, $2, $3, $4, NULL, false, $5, $6, $7, $8)
       RETURNING "id"`,
      [
        occurrence,
        payment.name,
        payment.category || 'Other',
        roundMoney(signedAmount),
        payment.id,
        userId,
        now,
        now,
      ],
    );

    await manager.query(
      `UPDATE "bg_public"."transactions" AS t
          SET "budgetCategoryId" = (
            SELECT bc."id"
              FROM "bg_public"."budget_categories" AS bc
              JOIN "bg_public"."budgets" AS b ON b."id" = bc."budgetId"
             WHERE b."userId" = $1
               AND b."type" = 'spending'
               AND $2::date BETWEEN b."startDate" AND b."endDate"
               AND lower(bc."name") = lower($3)
             ORDER BY (b."endDate" - b."startDate") ASC,
                      b."startDate" DESC,
                      bc."id" ASC
             LIMIT 1
          )
        WHERE t."id" = $4 AND t."amount" < 0`,
      [userId, occurrence, payment.category || 'Other', Number(row.id)],
    );

    return Number(row.id);
  }

  /** Moves the linked card: an expense adds to what it spends, income pays down. */
  private async applyToCard(
    manager: EntityManager,
    {
      payment,
      userId,
      now,
    }: { payment: ScheduledPayment; userId: number; now: Date },
  ): Promise<Card | null> {
    if (!payment.cardId) {
      return null;
    }
    const card = await this.lockCard(manager, payment.cardId, userId);
    if (!card) {
      return null;
    }
    // `balance` means different things per type: available money on a debit
    // card, outstanding debt on a credit card. The two therefore move in
    // opposite directions for the same movement. Income pays a credit card's
    // debt down and never leaves it below zero; a debit card can go negative,
    // which is the overdraft the owner has to see.
    const delta = payment.direction === 'expense' ? payment.amount : -payment.amount;
    card.balance = roundMoney(
      card.type === 'credit'
        ? Math.max(card.balance + delta, 0)
        : card.balance - delta,
    );
    card.updatedAt = now;
    return manager.getRepository(Card).save(card);
  }

  private lockCard(
    manager: EntityManager,
    cardId: number,
    userId: number,
  ): Promise<Card | null> {
    return manager.getRepository(Card).findOne({
      where: { id: cardId, user: { id: userId } },
      lock: { mode: 'pessimistic_write' },
    });
  }
}
