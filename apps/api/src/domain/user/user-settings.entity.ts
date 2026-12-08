import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
} from 'typeorm';
import { User } from './user.entity';
export type SupportedCurrency = 'USD' | 'EUR' | 'COP';

@Entity('user_settings')
export class UserSettings {
  @PrimaryGeneratedColumn() id: number;

  @Column() timezone: string;

  @Column({
    type: 'enum',
    enum: ['USD', 'EUR', 'COP'],
    enumName: 'currency_enum',
  })
  currency: SupportedCurrency;

  @Column() locale: string;

  @Column({ type: 'boolean', default: false })
  hasCompletedOnboarding: boolean;

  /**
   * Notification preferences chosen in the profile. They were local-only
   * until migration 1800000000036; the defaults here match that mock card so
   * an existing row keeps the switches the user used to see.
   */
  @Column({ type: 'boolean', default: true })
  emailNotifications: boolean;

  @Column({ type: 'boolean', default: true })
  budgetAlerts: boolean;

  @Column({ type: 'boolean', default: false })
  transactionAlerts: boolean;

  @Column({ type: 'boolean', default: false })
  marketingEmails: boolean;

  /**
   * Explicit permission for Finny to send financial context to an external
   * provider (GDPR art. 6(1)(a), migration 1800000000043). It starts false
   * for every row: silence is not consent.
   */
  @Column({ type: 'boolean', default: false })
  aiConsent: boolean;

  /** When the current consent state was recorded; null if never decided. */
  @Column({ type: 'timestamptz', nullable: true })
  aiConsentAt: Date | null;

  /** Version of the consent text accepted, so a later text can re-ask. */
  @Column({ type: 'varchar', length: 32, nullable: true })
  aiConsentVersion: string | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;

  @CreateDateColumn({ type: 'timestamp' })
  updatedAt: Date;

  // v1.7.4.1 — make the FK column name self-documenting. The DB
  // already has `userId` FK on `bg_public.user_settings` (see migration
  // `1776510954066-InitialMigration.ts`), so this is metadata-only,
  // schema-stays-the-same. Aligned with the explicit-`@JoinColumn`
  // pattern used by `Transaction`, `Budget`, `ExpenseCategory`,
  // `Overview` (where `@OneToMany` users can visually confirm the FK).
  // Without this, a future contributor reading the bare
  // `@ManyToOne(() => User) user: User` may assume the FK column is
  // the relation-camelCase default and write criteria like
  // `{ userId: id }` in a `tx.delete` call — which TypeORM rejects
  // because the entity has NO literal `userId` property. The relation-
  // traversal form `{ user: { id } }` is the canonical workaround;
  // this @JoinColumn annotation just makes the FK name explicit so
  // the audit surface shows it on the entity itself.
  @ManyToOne(() => User, (user) => user.settings)
  @JoinColumn({ name: 'userId' })
  user: User;
}
