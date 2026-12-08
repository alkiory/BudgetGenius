import {
  CreateDateColumn,
  Column,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * One campaign email that left the API for one address.
 *
 * The row exists to answer a single question later: when Resend reports a
 * bounce or a complaint for message `providerMessageId`, which campaign was
 * that? Without it the backoffice can only say that an address broke, not
 * which send broke it.
 *
 * `email` is stored as it was sent (Resend echoes it back in the webhook) and
 * `userId` is a convenience for joins; both may disagree after an address
 * change, and the message id is the identity that matters.
 */
@Entity('email_campaign_deliveries')
export class EmailCampaignDelivery {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int', name: 'campaignId' })
  campaignId: number;

  @Column({ type: 'int', name: 'userId', nullable: true })
  userId: number | null;

  @Column({ length: 320 })
  email: string;

  /** Resend's message id, echoed in every webhook event for this send. */
  @Column({ length: 128, name: 'providerMessageId', nullable: true })
  providerMessageId: string | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'sentAt' })
  sentAt: Date;
}
