import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Card } from '@domain/card/card.entity';
import { User } from '@domain/user/user.entity';

const money = {
  to: (value: number) => value,
  from: (value: number | string) => Number(value),
};

export const PAYMENT_DIRECTIONS = ['expense', 'income'] as const;
export type PaymentDirection = (typeof PAYMENT_DIRECTIONS)[number];

export const PAYMENT_FREQUENCIES = [
  'weekly',
  'biweekly',
  'monthly',
  'yearly',
] as const;
export type PaymentFrequency = (typeof PAYMENT_FREQUENCIES)[number];

/**
 * Moves an ISO day forward by one rhythm. Month-based rhythms clamp to the
 * last day of the target month (31 Jan + 1 month = 28/29 Feb) and then keep
 * the clamped day, so a payment never drifts into the next month.
 */
export const advanceDueDate = (
  iso: string,
  frequency: PaymentFrequency,
): string => {
  const [year, month, day] = iso.split('-').map(Number);
  if (frequency === 'weekly' || frequency === 'biweekly') {
    const date = new Date(Date.UTC(year, month - 1, day));
    date.setUTCDate(date.getUTCDate() + (frequency === 'weekly' ? 7 : 14));
    return date.toISOString().slice(0, 10);
  }

  const months = frequency === 'yearly' ? 12 : 1;
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
};

/**
 * Something the owner pays (a card bill, a service, a subscription) or
 * receives (the payroll) on a repeating rhythm. Nothing is connected to a
 * bank: the owner tells us who issues it, how often and how much, and marks
 * each occurrence as paid when it happens, which is the point where the
 * linked card balance moves.
 */
@Entity('scheduled_payments')
export class ScheduledPayment {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 80 })
  name: string;

  /** `expense` leaves the account, `income` is money coming in (payroll). */
  @Column({ type: 'varchar', length: 16, default: 'expense' })
  direction: PaymentDirection;

  @Column('numeric', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: money,
  })
  amount: number;

  /**
   * Category the generated ledger row carries. It is what a budget matches on,
   * so the owner picks where each schedule's money lands instead of every
   * occurrence showing up as an untagged "Other".
   */
  @Column({ type: 'varchar', length: 80, default: 'Other' })
  category: string;

  @Column({ type: 'varchar', length: 16, default: 'monthly' })
  frequency: PaymentFrequency;

  /** First pending occurrence, as a plain `YYYY-MM-DD` day. */
  @Column({ type: 'date', name: 'nextDueDate' })
  nextDueDate: string;

  /** Optional card the payment is charged to or lands on. */
  @Column({ type: 'integer', name: 'cardId', nullable: true })
  cardId?: number | null;

  @ManyToOne(() => Card, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'cardId' })
  card?: Card | null;

  @Column({ type: 'boolean', default: true })
  active: boolean;

  @CreateDateColumn({ type: 'timestamp', name: 'createdAt' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp', name: 'updatedAt' })
  updatedAt: Date;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  /**
   * Latest automation run, attached by the list query so the app can say why
   * a schedule did not go through. Not a column: it is read from the runs
   * table in the same request.
   */
  lastRun?: {
    occurrenceDate: string;
    status: 'paid' | 'failed';
    reason: 'insufficient_funds' | null;
  } | null;
}
