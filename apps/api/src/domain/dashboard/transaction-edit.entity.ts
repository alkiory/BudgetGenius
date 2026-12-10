import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * RF-04: one row per money change made to a ledger row that moves an account
 * or a budget. The ledger keeps only its latest state, so this table is the
 * record of what the edit moved — the previous and the saved values in the
 * same transaction as the edit itself.
 *
 * The snapshot is JSONB on purpose: the shape of a transaction grows with the
 * product, and history must keep reading after a column is added.
 */
@Entity('transaction_edits')
@Index('IDX_transaction_edits_transactionId', ['transactionId'])
export class TransactionEdit {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'integer' })
  transactionId: number;

  @Column({ type: 'integer' })
  userId: number;

  /** The row as it was before the edit. */
  @Column({ type: 'jsonb' })
  before: Record<string, unknown>;

  /** The row as the edit saved it. */
  @Column({ type: 'jsonb' })
  after: Record<string, unknown>;

  @CreateDateColumn({ type: 'timestamp', name: 'createdAt' })
  createdAt: Date;
}
