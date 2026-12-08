import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  BeforeInsert,
  OneToMany,
  BeforeUpdate,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { Budget } from '@domain/dashboard/budget.entity';
import { ExpenseCategory } from '@domain/dashboard/expense-category.entity';
import { Overview } from '@domain/dashboard/overview.entity';
import { Transaction } from '@domain/dashboard/transaction.entity';
import { UserSettings } from './user-settings.entity';

/** Shared bcrypt cost factor used by the entity hook in this file and by
 *  every service-layer manual hash (see `UserService.updateUser` and
 *  `AuthService.resetPassword`). Single source of truth so callers cannot
 *  silently drift. */
export const BCRYPT_COST = 10;

/**
 * Canonical form of an email: trimmed and lowercased.
 *
 * Emails are case-insensitive in practice, and the UNIQUE index on
 * `LOWER(email)` (migration 1800000000009) rejects a second signup that only
 * differs in casing. Every write and every lookup must therefore agree on this
 * form — otherwise the index blocks `Foo@x.com` while a login with that casing
 * cannot find the account stored as `foo@x.com`.
 */
export const normalizeEmail = (email: string): string =>
  email.trim().toLowerCase();

@Entity('users')
export class User {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column({ nullable: true })
  surname: string;

  /** Path of the uploaded profile photo (`/api/media/<file>`), if any. */
  @Column({ type: 'varchar', length: 300, nullable: true })
  imageUrl?: string | null;

  @Column()
  email: string;

  @Column({ nullable: true })
  password: string;

  @Column({ default: 'email' })
  authProvider: 'email' | 'google';

  @Column()
  role: string;

  @Column({ nullable: true })
  refreshToken: string;

  /**
   * When the owner opened the confirmation link from the welcome email.
   * Null for accounts that never confirmed and for Google sign-ins (the
   * provider already proved the mailbox). Optional so test fixtures and
   * older rows stay valid.
   */
  @Column({ type: 'timestamp', name: 'emailVerifiedAt', nullable: true })
  emailVerifiedAt?: Date | null;

  /**
   * Last bounce Resend reported for this address (11.5). `null` means no
   * bounce is known; a later `email.delivered` clears both fields.
   */
  @Column({ type: 'timestamptz', name: 'emailBouncedAt', nullable: true })
  emailBouncedAt?: Date | null;

  /** Resend's bounce type for the last bounce: `Permanent` or `Transient`. */
  @Column({
    type: 'varchar',
    length: 32,
    name: 'emailBounceType',
    nullable: true,
  })
  emailBounceType?: string | null;

  /** When the recipient marked our mail as spam, if ever. */
  @Column({ type: 'timestamptz', name: 'emailComplainedAt', nullable: true })
  emailComplainedAt?: Date | null;

  /**
   * Campaign behind the current bounce/complaint (11.8), resolved from the
   * Resend message id. Overwritten by every new issue and NULL when the event
   * cannot be traced to a campaign, so it never describes an older problem.
   */
  @Column({ type: 'int', name: 'emailIssueCampaignId', nullable: true })
  emailIssueCampaignId?: number | null;

  @Column({ default: true })
  /** @deprecated — always true for MVP. Will be removed in post-MVP cleanup. */
  isPremium: boolean;

  @CreateDateColumn({ type: 'timestamp', name: 'createdAt' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp', name: 'updatedAt' })
  updatedAt: Date;

  @BeforeInsert()
  @BeforeUpdate()
  async hashPassword() {
    if (this.password) {
      this.password = await bcrypt.hash(this.password, BCRYPT_COST);
    }
  }

  async comparePassword(attempt: string) {
    return await bcrypt.compare(attempt, this.password);
  }

  // Relations
  @OneToMany(() => Transaction, (transaction) => transaction.user)
  transactions: Transaction[];

  @OneToMany(() => Budget, (bp) => bp.user)
  budgets: Budget[];

  @OneToMany(() => ExpenseCategory, (ec) => ec.user)
  expenseCategories: ExpenseCategory[];

  @OneToMany(() => Overview, (overview) => overview.user)
  overviews: Overview[];

  @OneToMany(() => UserSettings, (settings) => settings.user)
  settings: UserSettings[];
}

export enum UserRole {
  USER = 'user',
  ADMIN = 'admin',
  /** Operator of the product backoffice (modules, API keys, announcements). */
  SUPERADMIN = 'superadmin',
}
