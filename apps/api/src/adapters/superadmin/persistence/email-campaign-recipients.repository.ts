import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User, UserRole } from '@domain/user/user.entity';
import { UserSettings } from '@domain/user/user-settings.entity';

/**
 * Who receives a marketing campaign.
 *
 * Marketing is opt-in: only accounts whose `marketingEmails` switch is on get
 * campaign email. It deliberately does NOT also require `emailNotifications`:
 * that switch governs account and security email, and a reader who turned
 * marketing on explicitly should not be dropped because of an unrelated
 * toggle. Superadmins are excluded so the operator's own account does not land
 * in every campaign.
 *
 * The locale travels with each recipient so the sender can pick the English
 * copy when the campaign has it.
 *
 * Lives in an adapter rather than the service so the send loop can be tested
 * without a query builder.
 */
export interface CampaignRecipient {
  /** Kept so a delivery can be tied to the account, not only the address. */
  userId: number | null;
  email: string;
  /** `user_settings.locale`, e.g. `es-CO` or `en-US`. */
  locale: string | null;
}
@Injectable()
export class EmailCampaignRecipientsRepository {
  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
  ) {}

  async findMarketingOptIns(): Promise<CampaignRecipient[]> {
    return this.users
      .createQueryBuilder('u')
      .innerJoin(UserSettings, 's', 's."userId" = u.id')
      .select([
        'u.id AS "userId"',
        'u.email AS email',
        's.locale AS locale',
      ])
      .where('s."marketingEmails" = true')
      .andWhere('u.role <> :role', { role: UserRole.SUPERADMIN })
      .orderBy('u.id', 'ASC')
      .getRawMany<CampaignRecipient>();
  }
}
