import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '@domain/user/user.entity';
import { UserSettings } from '@domain/user/user-settings.entity';
import { EmailCampaign } from '@domain/superadmin/email-campaign.entity';

/**
 * How many accounts one backoffice read may return. A bounce wave after a bad
 * campaign can touch thousands of rows, and the operator reads the top of the
 * list, not a dump: the counts above the list always cover every account.
 */
export const EMAIL_HEALTH_LIMIT = 200;

/** One account as the database knows it; dates stay as the driver returns them. */
export interface EmailHealthAccountRow {
  id: number;
  email: string;
  name: string;
  surname: string | null;
  bouncedAt: Date | string | null;
  bounceType: string | null;
  complainedAt: Date | string | null;
  marketingEmails: boolean;
  /** Subject of the campaign that caused this issue, when it is known. */
  campaignSubject: string | null;
}

export interface EmailHealthCountsRow {
  bounced: number;
  complained: number;
  accounts: number;
}

/**
 * Reads the deliverability flags the Resend webhook writes (11.5).
 *
 * The backoffice is aggregate-only everywhere else; this is the one place it
 * looks at rows, and it only ever sees what the webhook recorded: an address,
 * the bounce, the complaint and whether marketing mail is still on. No finance
 * data and no password material travel through here.
 */
@Injectable()
export class EmailHealthRepository {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(UserSettings)
    private readonly settings: Repository<UserSettings>,
  ) {}

  async findAccountsWithIssues(
    limit: number = EMAIL_HEALTH_LIMIT,
  ): Promise<EmailHealthAccountRow[]> {
    return this.users
      .createQueryBuilder('u')
      .leftJoin(UserSettings, 's', 's."userId" = u.id')
      .leftJoin(EmailCampaign, 'c', 'c.id = u."emailIssueCampaignId"')
      .select('u.id', 'id')
      .addSelect('u.email', 'email')
      .addSelect('u.name', 'name')
      .addSelect('u.surname', 'surname')
      .addSelect('u."emailBouncedAt"', 'bouncedAt')
      .addSelect('u."emailBounceType"', 'bounceType')
      .addSelect('u."emailComplainedAt"', 'complainedAt')
      .addSelect('c.subject', 'campaignSubject')
      // Accounts without settings (never opened the app) still count as
      // "marketing off": they cannot be receiving a campaign.
      .addSelect('COALESCE(s."marketingEmails", false)', 'marketingEmails')
      .where(
        'u."emailBouncedAt" IS NOT NULL OR u."emailComplainedAt" IS NOT NULL',
      )
      // Most recent problem first, whichever of the two it was.
      .orderBy(
        `GREATEST(COALESCE(u."emailBouncedAt", 'epoch'), COALESCE(u."emailComplainedAt", 'epoch'))`,
        'DESC',
      )
      .limit(limit)
      .getRawMany<EmailHealthAccountRow>();
  }

  /** Existence check for the two operator actions. */
  async findAccountId(id: number): Promise<number | null> {
    const row = await this.users.findOne({ where: { id }, select: ['id'] });
    return row ? row.id : null;
  }

  /**
   * Clears the bounce once the operator knows the address works again (the
   * account replied, or a delivery succeeded and the webhook has not arrived
   * yet). A later bounce simply stamps it again.
   */
  async clearBounce(id: number): Promise<void> {
    await this.users.update(
      { id },
      { emailBouncedAt: null, emailBounceType: null },
    );
  }

  /** Stops campaign email for this account; account and security mail stay on. */
  async disableMarketing(id: number): Promise<void> {
    // The entity exposes the relation, not a `userId` column (see the
    // @JoinColumn note in user-settings.entity.ts).
    await this.settings.update({ user: { id } }, { marketingEmails: false });
  }

  async countIssues(): Promise<EmailHealthCountsRow> {
    const [bounced, complained, accounts] = await Promise.all([
      this.users
        .createQueryBuilder('u')
        .where('u."emailBouncedAt" IS NOT NULL')
        .getCount(),
      this.users
        .createQueryBuilder('u')
        .where('u."emailComplainedAt" IS NOT NULL')
        .getCount(),
      this.users
        .createQueryBuilder('u')
        .where(
          'u."emailBouncedAt" IS NOT NULL OR u."emailComplainedAt" IS NOT NULL',
        )
        .getCount(),
    ]);

    return { bounced, complained, accounts };
  }
}
