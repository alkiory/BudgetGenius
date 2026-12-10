import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '@domain/user/user.entity';

const money = {
  to: (value: number) => value,
  from: (value: number | string) => Number(value),
};

const optionalMoney = {
  to: (value: number | null) => value,
  from: (value: number | string | null) =>
    value == null ? null : Number(value),
};

/**
 * A card the account holder typed in by hand. There is no bank connection:
 * the balance is whatever the user says it is, and it is the number future
 * scheduled payments (4.2) and automation runs (4.4) will read and adjust.
 */
@Entity('cards')
export class Card {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 80 })
  name: string;

  /**
   * `debit` spends money the account already has; `credit` draws on the
   * limit stored in `creditLimit`. The direction decides which figure the
   * card surfaces and how a future payment is applied to it.
   */
  @Column({ type: 'varchar', length: 16, default: 'debit' })
  type: 'debit' | 'credit';

  /** Last four digits as the user typed them; the full number is never stored. */
  @Column({ type: 'varchar', length: 4, nullable: true })
  last4?: string | null;

  /**
   * Current balance: available money for debit, outstanding debt for credit.
   * An expense raises a credit balance (more debt) and lowers a debit balance
   * (less money); income does the opposite. The sign follows the meaning, not
   * the card type, so the two never share one formula.
   */
  @Column('numeric', {
    precision: 12,
    scale: 2,
    default: 0,
    transformer: money,
  })
  balance: number;

  /** Approved line of a credit card. Null for debit cards. */
  @Column('numeric', {
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: optionalMoney,
  })
  creditLimit?: number | null;

  /**
   * Explicit display color. Null keeps the debit/credit default gradient.
   */
  @Column({ type: 'varchar', length: 16, nullable: true })
  color?: string | null;

  @CreateDateColumn({ type: 'timestamp', name: 'createdAt' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp', name: 'updatedAt' })
  updatedAt: Date;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;
}
