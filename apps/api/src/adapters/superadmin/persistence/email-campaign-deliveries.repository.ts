import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EmailCampaignDelivery } from '@domain/superadmin/email-campaign-delivery.entity';

export interface RecordCampaignDelivery {
  campaignId: number;
  userId: number | null;
  email: string;
  /** Resend's message id; `unknown` when the API returned no id. */
  providerMessageId: string | null;
}

/**
 * Campaign delivery bookkeeping (11.8).
 *
 * Two directions: the sender writes a row per email that went out, and the
 * webhook reads it back from Resend's message id to know which campaign broke.
 *
 * The lookup is exact on purpose. Falling back to "the last campaign sent to
 * this address" would blame a campaign for a password-reset bounce, which is
 * precisely the confusion this feature exists to remove.
 */
@Injectable()
export class EmailCampaignDeliveriesRepository {
  constructor(
    @InjectRepository(EmailCampaignDelivery)
    private readonly repo: Repository<EmailCampaignDelivery>,
  ) {}

  async record(delivery: RecordCampaignDelivery): Promise<void> {
    await this.repo.insert({
      campaignId: delivery.campaignId,
      userId: delivery.userId,
      email: delivery.email,
      // The mailer returns 'unknown' when Resend answered without an id;
      // storing that literal would make every such send look like one message.
      providerMessageId:
        delivery.providerMessageId && delivery.providerMessageId !== 'unknown'
          ? delivery.providerMessageId
          : null,
    });
  }

  /** The campaign behind a Resend message id, or null when it is not ours. */
  async findCampaignByMessageId(
    providerMessageId: string,
  ): Promise<number | null> {
    const row = await this.repo.findOne({
      where: { providerMessageId },
      select: ['campaignId'],
      order: { id: 'DESC' },
    });
    return row?.campaignId ?? null;
  }
}
