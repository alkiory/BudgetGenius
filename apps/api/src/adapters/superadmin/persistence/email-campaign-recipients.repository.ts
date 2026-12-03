import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User, UserRole } from '@domain/user/user.entity';
import { UserSettings } from '@domain/user/user-settings.entity';

/**
 * Who receives a marketing campaign.
 *
 * Marketing is opt-in: only accounts whose `marketingEmails` switch is on get
 * campaign email, regardless of the other notification preferences (account
 * and budget alerts are separate, transactional-ish flows). Superadmins are
 * excluded so the operator's own account does not land in every campaign.
 *
 * Lives in an adapter rather than the service so the send loop can be tested
 * without a query builder.
 */
@Injectable()
export class EmailCampaignRecipientsRepository {
  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
  ) {}

  async findMarketingOptIns(): Promise<{ email: string }[]> {
    return this.users
      .createQueryBuilder('u')
      .innerJoin(UserSettings, 's', 's."userId" = u.id')
      .select('u.email', 'email')
      .where('s."marketingEmails" = true')
      .andWhere('u.role <> :role', { role: UserRole.SUPERADMIN })
      .orderBy('u.id', 'ASC')
      .getRawMany<{ email: string }>();
  }
}
