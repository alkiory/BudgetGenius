import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  EmailCampaign,
  EmailCampaignStatus,
} from '@domain/superadmin/email-campaign.entity';
import {
  CreateEmailCampaignDto,
  UpdateEmailCampaignDto,
} from '@application/superadmin/dto/email-campaign.dto';
import {
  CampaignRecipient,
  EmailCampaignRecipientsRepository,
} from '@adapters/superadmin/persistence/email-campaign-recipients.repository';
import { EmailCampaignDeliveriesRepository } from '@adapters/superadmin/persistence/email-campaign-deliveries.repository';
import { ResendMailerService } from '@infrastructure/mail/resend-mailer.service';
import { LoggingService } from '@infrastructure/log/logger.service';

/**
 * Campaign emails for the backoffice.
 *
 * Sending is deliberately plain: recipients are the marketing opt-ins (see
 * `EmailCampaignRecipientsRepository`), each one gets the campaign through
 * Resend, and failures are counted instead of aborting the run. There is no
 * retry queue; the backoffice surfaces `failures` so an operator can decide
 * whether to resend a corrected campaign.
 *
 * Scheduling uses an in-process ticker because this deployment runs one API
 * instance. The due row is claimed with a conditional update (`scheduled` →
 * `sending`) before any mail goes out, so two ticks — or a manual send racing
 * the ticker — cannot deliver the same campaign twice.
 */
@Injectable()
export class EmailCampaignService implements OnModuleInit, OnModuleDestroy {
  /** Hard ceiling per run; also the Resend free-tier pressure valve. */
  static readonly MAX_RECIPIENTS = 200;

  /**
   * A `sending` campaign older than this is treated as abandoned. 200
   * sequential Resend calls finish well inside it, so a live run is never
   * released by mistake (which would deliver duplicates).
   */
  static readonly STUCK_AFTER_MS = 15 * 60 * 1000;

  private timer: NodeJS.Timeout | null = null;
  private readonly logger = new Logger(EmailCampaignService.name);

  constructor(
    @InjectRepository(EmailCampaign)
    private readonly repo: Repository<EmailCampaign>,
    private readonly recipients: EmailCampaignRecipientsRepository,
    private readonly deliveries: EmailCampaignDeliveriesRepository,
    private readonly mailer: ResendMailerService,
    private readonly logging: LoggingService,
  ) {}

  onModuleInit(): void {
    // Unit and e2e tests instantiate the service directly or in a testing
    // module; a background timer there would leak into unrelated suites.
    if (process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID) return;
    this.timer = setInterval(() => {
      void this.dispatchDue().catch((error) =>
        this.logging.error(
          `🚨 Campaign dispatcher failed: ${(error as Error).message}`,
        ),
      );
    }, 60_000);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  findAll(): Promise<EmailCampaign[]> {
    return this.repo.find({ order: { createdAt: 'DESC' } });
  }

  create(dto: CreateEmailCampaignDto): Promise<EmailCampaign> {
    const scheduledAt = dto.scheduledAt ? new Date(dto.scheduledAt) : null;
    return this.repo.save(
      this.repo.create({
        subject: dto.subject.trim(),
        body: dto.body.trim(),
        subjectEn: dto.subjectEn?.trim() || null,
        bodyEn: dto.bodyEn?.trim() || null,
        status: scheduledAt ? 'scheduled' : 'draft',
        scheduledAt,
        sentAt: null,
        recipients: 0,
        failures: 0,
      }),
    );
  }

  async update(
    id: number,
    dto: UpdateEmailCampaignDto,
  ): Promise<EmailCampaign> {
    const campaign = await this.findRow(id);
    this.assertEditable(campaign);

    if (dto.subject !== undefined) campaign.subject = dto.subject.trim();
    if (dto.body !== undefined) campaign.body = dto.body.trim();
    if (dto.subjectEn !== undefined)
      campaign.subjectEn = dto.subjectEn.trim() || null;
    if (dto.bodyEn !== undefined) campaign.bodyEn = dto.bodyEn.trim() || null;
    if (dto.scheduledAt !== undefined) {
      campaign.scheduledAt = new Date(dto.scheduledAt);
      campaign.status = 'scheduled';
    }
    return this.repo.save(campaign);
  }

  async remove(id: number): Promise<{ deleted: true }> {
    const campaign = await this.findRow(id);
    // A sent campaign is delivery history; deleting it would erase how many
    // people received it and when. A campaign being sent is worse: the row
    // would disappear while its emails are still going out.
    if (campaign.status === 'sent' || campaign.status === 'sending') {
      throw new ConflictException(
        `Campaign ${id} is ${campaign.status} and cannot be deleted`,
      );
    }
    await this.repo.delete(id);
    return { deleted: true };
  }

  /** Send a draft or scheduled campaign now, bypassing its schedule. */
  async sendNow(id: number): Promise<EmailCampaign> {
    this.assertProductionSender();
    const campaign = await this.findRow(id);
    this.assertEditable(campaign);

    const claimed = await this.repo.update(
      { id, status: campaign.status },
      { status: 'sending', sendingStartedAt: new Date() },
    );
    if (!claimed.affected) {
      throw new ConflictException('The campaign is already being sent');
    }
    return this.send(campaign);
  }

  /**
   * Recover a campaign whose sending process died.
   *
   * There is no automatic retry: a campaign that was half-sent would duplicate
   * email to everyone who already got it. The operator decides, after which
   * the row is editable again (draft, or scheduled if it had a date). The
   * cooldown keeps a live, slow run from being released underneath it.
   */
  async releaseStuck(id: number): Promise<EmailCampaign> {
    const campaign = await this.findRow(id);
    if (campaign.status !== 'sending') {
      throw new ConflictException(
        `Campaign ${id} is ${campaign.status}, not sending`,
      );
    }

    const claimedAt =
      campaign.sendingStartedAt?.getTime() ?? campaign.updatedAt.getTime();
    if (Date.now() - claimedAt < EmailCampaignService.STUCK_AFTER_MS) {
      throw new ConflictException(
        `Campaign ${id} may still be sending; try again later`,
      );
    }

    campaign.status = campaign.scheduledAt ? 'scheduled' : 'draft';
    campaign.sendingStartedAt = null;
    campaign.sentAt = null;
    campaign.recipients = 0;
    campaign.failures = 0;
    return this.repo.save(campaign);
  }

  /**
   * Send every scheduled campaign whose moment has passed. Returns how many
   * runs were claimed so the ticker can log a line when it does real work.
   */
  async dispatchDue(now = new Date()): Promise<number> {
    const due = await this.repo
      .createQueryBuilder('c')
      .where('c.status = :status', { status: 'scheduled' })
      .andWhere('c."scheduledAt" IS NOT NULL')
      .andWhere('c."scheduledAt" <= :now', { now })
      .orderBy('c."scheduledAt"', 'ASC')
      .limit(10)
      .getMany();

    // Leave due campaigns scheduled rather than claiming and failing them:
    // once MAIL_FROM is fixed the next tick delivers normally.
    if (due.length > 0 && this.mailer.usesTestSender()) {
      this.logging.error(
        '🚨 Campaign dispatcher skipped: MAIL_FROM is still the Resend test sender, which only delivers to the account owner',
      );
      return 0;
    }

    let sent = 0;
    for (const campaign of due) {
      const claimed = await this.repo.update(
        { id: campaign.id, status: 'scheduled' },
        { status: 'sending', sendingStartedAt: new Date() },
      );
      if (!claimed.affected) continue;
      await this.send(campaign);
      sent++;
    }
    if (sent > 0) {
      this.logging.log(`📨 Campaign dispatcher sent ${sent} campaign(s)`);
    }
    return sent;
  }

  private async send(campaign: EmailCampaign): Promise<EmailCampaign> {
    this.assertProductionSender();
    const optIns = await this.recipients.findMarketingOptIns();
    const targets = optIns.slice(0, EmailCampaignService.MAX_RECIPIENTS);

    let delivered = 0;
    let failures = 0;
    for (const recipient of targets) {
      const english = Boolean(recipient.locale?.toLowerCase().startsWith('en'));
      const subject =
        english && campaign.subjectEn ? campaign.subjectEn : campaign.subject;
      const body = english && campaign.bodyEn ? campaign.bodyEn : campaign.body;
      try {
        const messageId = await this.mailer.sendCampaign(
          recipient.email,
          subject,
          body,
          english ? 'en' : 'es',
        );
        // Remember which campaign this message was, so a later bounce can
        // name it instead of only naming the address (11.8).
        await this.recordDelivery(campaign.id, recipient, messageId);
        delivered++;
      } catch {
        // The mailer already logged the reason with its counters; keep going
        // so one bad address does not strand the rest of the campaign.
        failures++;
      }
    }

    campaign.status = 'sent';
    campaign.sentAt = new Date();
    campaign.sendingStartedAt = null;
    campaign.recipients = delivered;
    campaign.failures = failures;
    const saved = await this.repo.save(campaign);

    this.logging.log(
      `📨 Campaign ${campaign.id} ("${campaign.subject}") finished: ${delivered} sent, ${failures} failed`,
    );
    if (optIns.length > targets.length) {
      this.logger.warn(
        `Campaign ${campaign.id} was capped at ${EmailCampaignService.MAX_RECIPIENTS} recipients of ${optIns.length}`,
      );
    }
    return saved;
  }

  /**
   * Bookkeeping must never turn a delivered email into a reported failure: the
   * operator would resend the whole campaign and duplicate it.
   */
  private async recordDelivery(
    campaignId: number,
    recipient: CampaignRecipient,
    providerMessageId: string,
  ): Promise<void> {
    try {
      await this.deliveries.record({
        campaignId,
        userId: recipient.userId ?? null,
        email: recipient.email,
        providerMessageId,
      });
    } catch (error) {
      this.logging.warn(
        `Could not record delivery of campaign ${campaignId} to ${recipient.email}: ${(error as Error).message}`,
      );
    }
  }

  private async findRow(id: number): Promise<EmailCampaign> {
    const campaign = await this.repo.findOne({ where: { id } });
    if (!campaign) {
      throw new NotFoundException(`Campaign ${id} not found`);
    }
    return campaign;
  }

  /**
   * Refuse to fan a campaign out from Resend's sandbox sender.
   *
   * Password reset can boot with `MAIL_FROM=onboarding@resend.dev` and log a
   * warning, but a campaign reports "N sent" while the mail never leaves the
   * Resend account owner. The API surfaces a 409 instead.
   */
  private assertProductionSender(): void {
    if (this.mailer.usesTestSender()) {
      throw new ConflictException(
        'Email campaigns need a production sender: MAIL_FROM is still the Resend test address',
      );
    }
  }

  private assertEditable(campaign: EmailCampaign): void {
    const locked: EmailCampaignStatus[] = ['sending', 'sent'];
    if (locked.includes(campaign.status)) {
      throw new ConflictException(
        `Campaign ${campaign.id} is ${campaign.status} and cannot be changed`,
      );
    }
  }
}
