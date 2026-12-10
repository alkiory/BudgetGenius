import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { Card } from '@domain/card/card.entity';
import { ScheduledPayment } from '@domain/payment/scheduled-payment.entity';

const money = {
  to: (value: number) => value,
  from: (value: number | string) => Number(value),
};

export const RUN_STATUSES = ['paid', 'failed'] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

export const RUN_FAILURE_REASONS = ['insufficient_funds'] as const;
export type RunFailureReason = (typeof RUN_FAILURE_REASONS)[number];

/** Latest run attached to a schedule in the list response. */
export interface ScheduledPaymentRunSummary {
  occurrenceDate: string;
  status: RunStatus;
  reason: RunFailureReason | null;
}

/**
 * One row per occurrence the automation touched. It is the audit trail the
 * user reads to know what ran, on which card, and why a payment did not go
 * through. The unique (scheduledPaymentId, occurrenceDate) index is what
 * makes a second sweep a no-op instead of a second charge.
 */
@Entity('scheduled_payment_runs')
export class ScheduledPaymentRun {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'integer', name: 'userId' })
  userId: number;

  @Column({ type: 'integer', name: 'scheduledPaymentId', nullable: true })
  scheduledPaymentId?: number | null;

  @Column({ type: 'date', name: 'occurrenceDate' })
  occurrenceDate: string;

  @Column('numeric', { precision: 12, scale: 2, default: 0, transformer: money })
  amount: number;

  @Column({ type: 'integer', name: 'cardId', nullable: true })
  cardId?: number | null;

  @Column({ type: 'varchar', length: 16 })
  status: RunStatus;

  /** Only set when the run could not be applied. */
  @Column({ type: 'varchar', length: 32, nullable: true })
  reason?: RunFailureReason | null;

  @Column({ type: 'integer', name: 'transactionId', nullable: true })
  transactionId?: number | null;

  /**
   * When the sweep last looked at this occurrence. It moves on every retry and
   * is what the once-a-day rule reads; `createdAt` stays the day the row was
   * first written.
   */
  @Column({ type: 'timestamp', name: 'lastAttemptAt' })
  lastAttemptAt: Date;

  @CreateDateColumn({ type: 'timestamp', name: 'createdAt' })
  createdAt: Date;
}

/**
 * True when the card cannot carry the expense. A debit card spends money it
 * has, a credit card spends up to its line; money coming in never fails and a
 * schedule without a card has no figure to check.
 */
export const insufficientFunds = (
  payment: Pick<ScheduledPayment, 'direction' | 'amount'>,
  card: Pick<Card, 'type' | 'balance' | 'creditLimit'> | null,
): boolean => {
  if (!card || payment.direction !== 'expense') {
    return false;
  }
  // A cent of tolerance keeps 12.99 vs 12.99 from failing on float noise.
  if (card.type === 'credit') {
    return (
      card.creditLimit != null &&
      card.balance + payment.amount > card.creditLimit + 0.001
    );
  }
  return card.balance + 0.001 < payment.amount;
};
