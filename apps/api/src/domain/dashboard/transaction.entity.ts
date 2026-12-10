import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../user/user.entity';
import { BudgetCategory } from './budget-category.entity';

@Entity('transactions')
export class Transaction {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'date' })
  date: Date;

  @Column()
  description: string;

  @Column()
  category: string;

  /**
   * D2.2: attribution frozen at write time. `NULL` means "not attributed"
   * (income, ambiguous category or no matching budget) and readers fall
   * back to the legacy window + category-name match. `ON DELETE SET NULL`
   * means deleting a category never deletes ledger rows.
   */
  @Column({ type: 'integer', nullable: true })
  budgetCategoryId: number | null;

  @ManyToOne(() => BudgetCategory, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'budgetCategoryId' })
  budgetCategory?: BudgetCategory | null;

  @Column('numeric', {
    transformer: {
      to: (value: number) => value,
      from: (value: number | string) => {
        return Number(value);
      },
    },
  })
  amount: number;

  @Column({ type: 'varchar', length: 32, nullable: true })
  recurrence: string | null;

  /**
   * True when this ledger row is a transfer into a savings goal. Persisted on
   * the row so deleting the goal or category later does not turn historical
   * savings deposits into ordinary expenses in reports or dashboard totals.
   */
  @Column({ type: 'boolean', default: false })
  isSavingsDeposit: boolean;

  // Optional in the type so the many fixtures and partial reads that predate
  // the column keep compiling; the column itself is NOT NULL with a default.
  @Column({ type: 'boolean', default: false, nullable: false })
  isShared?: boolean;

  /**
   * Receipt of the import that created this row (`NULL` for rows typed in by
   * hand). Kept on the row so a replayed upload can tell which of its rows are
   * missing — deleted by the user since — instead of reporting an import whose
   * data is gone. `ON DELETE SET NULL` keeps ledger rows when an account's
   * receipts are removed.
   */
  @Column({ type: 'integer', nullable: true })
  importReceiptId: number | null;

  /**
   * RF-03: the account the money came from (or landed in), frozen at write
   * time. `NULL` for rows typed in by hand without an account. `ON DELETE
   * SET NULL` keeps the history when the card is deleted.
   */
  @Column({ type: 'integer', nullable: true })
  cardId: number | null;

  /**
   * 4.4: occurrence of a scheduled payment this row was generated from
   * (`NULL` for rows typed in by hand or imported). `ON DELETE SET NULL`
   * keeps the paid history when a schedule is deleted.
   */
  @Column({ type: 'integer', nullable: true })
  scheduledPaymentId: number | null;

  /**
   * Frozen identity of the spreadsheet row this transaction came from.
   * Edits rewrite `description`, `category` and `amount` in place, so a
   * replayed upload has to compare against this key to know the row is still
   * present instead of inserting the original next to the edited version.
   */
  // `text`, not a limited varchar: the key carries the row's own fields,
  // memo included, and a bounded column would turn a long memo into a failed
  // upload.
  @Column({ type: 'text', nullable: true })
  importSourceKey: string | null;

  @CreateDateColumn({ type: 'timestamp', name: 'createdAt' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp', name: 'updatedAt' })
  updatedAt: Date;

  @ManyToOne(() => User, (user) => user.transactions)
  @JoinColumn({ name: 'userId' })
  user: User;
}
