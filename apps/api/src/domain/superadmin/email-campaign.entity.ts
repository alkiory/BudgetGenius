import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * Lifecycle of a campaign email:
 *
 *   draft → scheduled → sending → sent
 *
 * `sending` is the claim state: the dispatcher flips a due row to it with a
 * conditional update so two ticks (or a manual send racing the scheduler)
 * cannot deliver the same campaign twice. A crash mid-send leaves the row in
 * `sending`, which is visible in the backoffice instead of silently resending.
 */
export type EmailCampaignStatus = 'draft' | 'scheduled' | 'sending' | 'sent';

/**
 * A marketing email authored from the backoffice.
 *
 * `body` is plain text on purpose: the mailer escapes it and renders the HTML
 * wrapper, so an operator cannot inject markup (or break out of the template)
 * from the campaign form.
 */
@Entity('email_campaigns')
export class EmailCampaign {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 140 })
  subject: string;

  @Column({ type: 'text' })
  body: string;

  /** Optional English copy for recipients whose locale is English. */
  @Column({ length: 140, nullable: true })
  subjectEn: string | null;

  @Column({ type: 'text', nullable: true })
  bodyEn: string | null;

  @Column({ length: 16, default: 'draft' })
  status: EmailCampaignStatus;

  /** When the dispatcher claimed the row; used to detect abandoned sends. */
  @Column({ type: 'timestamptz', name: 'sendingStartedAt', nullable: true })
  sendingStartedAt: Date | null;

  /** When the dispatcher should send it; null for a draft. */
  @Column({ type: 'timestamptz', name: 'scheduledAt', nullable: true })
  scheduledAt: Date | null;

  @Column({ type: 'timestamptz', name: 'sentAt', nullable: true })
  sentAt: Date | null;

  /** Confirmed deliveries and per-recipient failures of the last run. */
  @Column({ type: 'int', default: 0 })
  recipients: number;

  @Column({ type: 'int', default: 0 })
  failures: number;

  @CreateDateColumn({ type: 'timestamp', name: 'createdAt' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp', name: 'updatedAt' })
  updatedAt: Date;
}
