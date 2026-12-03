import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Card } from '@domain/card/card.entity';
import {
  advanceDueDate,
  ScheduledPayment,
} from '@domain/payment/scheduled-payment.entity';

const roundMoney = (value: number): number => Number(Number(value).toFixed(2));

/** Outcome of paying an occurrence; `stale` means the day already moved on. */
export type PayOccurrenceResult =
  | { status: 'paid'; payment: ScheduledPayment; card: Card | null }
  | { status: 'stale'; payment: ScheduledPayment };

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
  ) {}

  findByUser(userId: number): Promise<ScheduledPayment[]> {
    return this.repo.find({
      where: { user: { id: userId } },
      relations: { card: true },
      order: { nextDueDate: 'ASC', id: 'ASC' },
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
   * 4.4 — executes the pending occurrence: writes its ledger row, applies the
   * amount to the linked card and rolls the schedule forward, all inside one
   * transaction.
   *
   * The schedule row is locked first, so two taps cannot both pay. The caller
   * forwards the occurrence it saw on screen; if the stored day already moved
   * on, nothing is written and `stale` lets the service answer 409 instead of
   * silently paying the next month. The partial unique index on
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
    occurrenceDate?: string;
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
      if (occurrenceDate && occurrenceDate !== occurrence) {
        return { status: 'stale', payment };
      }

      const signedAmount =
        payment.direction === 'expense' ? -payment.amount : payment.amount;
      const now = new Date();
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

      let card: Card | null = null;
      if (payment.cardId) {
        const cards = manager.getRepository(Card);
        card = await cards.findOne({
          where: { id: payment.cardId, user: { id: userId } },
          lock: { mode: 'pessimistic_write' },
        });
        if (card) {
          card.balance = roundMoney(
            payment.direction === 'expense'
              ? card.balance + payment.amount
              : card.type === 'credit'
              ? Math.max(card.balance - payment.amount, 0)
              : card.balance + payment.amount,
          );
          card.updatedAt = now;
          card = await cards.save(card);
        }
      }

      payment.nextDueDate = advanceDueDate(
        payment.nextDueDate,
        payment.frequency,
      );
      payment.updatedAt = now;
      const updated = await payments.save(payment);
      updated.card = card ?? null;

      return { status: 'paid', payment: updated, card };
    });
  }
}
