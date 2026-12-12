import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import { LoggingService } from '@infrastructure/log/logger.service';
import {
  renderCampaignEmail,
  renderTransactionalEmail,
  type TransactionalEmails,
  type TransactionalTemplate,
} from './email-templates';

/**
 * Resend-based transactional mailer for My Kinyuu.
 *
 * Delivers the password recovery link through Resend's HTTP API (no SMTP
 * setup required) and is the single transport for every outbound message.
 * Templates are rendered by `email-templates.ts`; this service only owns the
 * client, the sender, the counters and the failure path.
 *
 * Provider resolution: RESEND_API_KEY env var. Resend's free tier ships
 * from `onboarding@resend.dev` until a custom domain is verified in
 * their dashboard; this code reads `MAIL_FROM` so you can override the
 * sender without redeploying.
 *
 * Hard-fail on missing config: if `RESEND_API_KEY` is unset the service
 * throws at construction time so the process refuses to boot rather
 * than silently swallowing every email — security-critical because
 * `forgot-password` returning success-without-delivery was the original
 * production bug.
 *
 * Send counters: per-call sent counters (attempts → successes / failures)
 * surface through `LoggingService` so ops can see Resend's free-tier
 * daily cap (~100/day from `onboarding@resend.dev`) being pressured.
 * Milestone log lines fire every `MAILER_COUNTER_MILESTONE` successful
 * sends (env-configurable, default 25) with the running totals;
 * failures log immediately at `error` level.
 *
 * Per-process limitation: counters are instance-local and reset on
 * process restart, so they do NOT auto-reset at "midnight UTC". For
 * multi-instance deployments swap for a Redis-backed counter
 * (out of scope here, but flagged in the comment so the call site is
 * obvious when it matters).
 *
 * Ops visibility note: `LoggingService` is a Winston-backed logger that
 * writes to `stdout` (via the Console transport) AND to
 * `logs/app.log` / `logs/error.log`. In Docker without a persistent
 * volume mounted at `/app/logs/`, the file writes silently fail; what
 * the operator sees is the container's stdout — so the milestone and
 * failure lines ARE surfaced via whatever Docker log driver / journald /
 * CloudWatch is forwarding stdout. The file log is best-effort
 * secondary storage in production.
 */
@Injectable()
export class ResendMailerService {
  /**
   * Number of successes between milestone log lines. Default 25 emits
   * ~4 lines/day against Resend's free-tier ~100/day ceiling. Ops can
   * tune density via the `MAILER_COUNTER_MILESTONE` env var without a
   * redeploy.
   */
  private static readonly DEFAULT_COUNTER_MILESTONE = 25;

  private readonly counterMilestone: number;

  private readonly client: Resend;
  private readonly from: string;

  // Counter state — instance-local. Resets when the process restarts;
  // for multi-instance or shared global rate-limit visibility, swap
  // for a Redis-backed INCR on a 24h-TTL key.
  private mailerAttempts = 0;
  private mailerSuccesses = 0;
  private mailerFailures = 0;

  constructor(
    configService: ConfigService,
    private readonly logger: LoggingService,
  ) {
    const apiKey = configService.get<string>('RESEND_API_KEY');
    if (!apiKey) {
      throw new Error(
        'RESEND_API_KEY is required for outbound transactional mail. Add it to the .env(development/production) file.',
      );
    }
    this.client = new Resend(apiKey);
    this.from =
      configService.get<string>('MAIL_FROM') ??
      'My Kinyuu <onboarding@resend.dev>';

    // Resend's sandbox sender only delivers to the address that owns the
    // Resend account (see https://resend.com/docs/send-with-nodejs): using it
    // for password recovery silently fails for every other user. Warn loudly
    // instead of throwing so an existing deployment keeps booting, but make it
    // impossible to miss in production logs.
    if (/@resend\.dev/i.test(this.from)) {
      const warning =
        `MAIL_FROM is using Resend's test sender ("${this.from}"). ` +
        'Resend only delivers @resend.dev mail to the Resend account owner. ' +
        'Verify a domain at https://resend.com/domains and set MAIL_FROM to a ' +
        'sender on that domain before relying on password recovery.';
      if (configService.get<string>('NODE_ENV') === 'production') {
        this.logger.error(`🚨 ${warning}`);
      } else {
        this.logger.warn(`⚠️ ${warning}`);
      }
    }
    // Env-configurable milestone so ops can tune log density without
    // a redeploy. Falls back to the static default when unset or zero
    // (e.g., an empty string from the env file).
    const raw = configService.get<number | string>('MAILER_COUNTER_MILESTONE');
    const parsed = Number(raw);
    this.counterMilestone =
      Number.isFinite(parsed) && parsed > 0
        ? parsed
        : ResendMailerService.DEFAULT_COUNTER_MILESTONE;
  }

  /**
   * Whether outbound mail is still going through Resend's sandbox sender.
   *
   * `@resend.dev` only delivers to the Resend account owner, so campaign mail
   * sent from it silently reaches nobody else. Callers that fan out to real
   * accounts check this and refuse instead of reporting a successful send.
   */
  usesTestSender(): boolean {
    return /@resend\.dev/i.test(this.from);
  }

  /**
   * Send a registered transactional template. The template name and its data
   * are typed by `TransactionalEmails`, so a missing field is a compile error
   * instead of a broken email at send time.
   */
  async sendTransactional<K extends TransactionalTemplate>(
    to: string,
    template: K,
    data: TransactionalEmails[K],
  ): Promise<string> {
    const { subject, html, label } = renderTransactionalEmail(template, data);
    return this.deliver(to, subject, html, label);
  }

  /**
   * Send a password-reset email. The reset URL must be fully qualified
   * (https://…). Returns the Resend message id; throws on transport
   * error so the caller (AuthService) can surface a 5xx.
   */
  async sendPasswordReset(to: string, resetUrl: string): Promise<string> {
    return this.sendTransactional(to, 'password-reset', { resetUrl });
  }

  /**
   * Security notice for the owner of a Google-only account that just added a
   * password. No credential and no link: the message only reports the change.
   */
  async sendPasswordCreatedNotice(to: string): Promise<string> {
    return this.sendTransactional(to, 'password-created', { email: to });
  }

  /**
   * Marketing / campaign email authored in the backoffice.
   *
   * The campaign body is plain text: it is escaped and wrapped in the branded
   * template here, so an operator cannot inject markup into an email from the
   * campaign form. Counters and failure logging are shared with the password
   * reset so one cap-pressure alert covers every outbound email.
   */
  async sendCampaign(
    to: string,
    subject: string,
    text: string,
    locale: 'es' | 'en' = 'es',
  ): Promise<string> {
    const rendered = renderCampaignEmail(subject, text, locale);
    return this.deliver(to, rendered.subject, rendered.html, rendered.label);
  }

  /**
   * Shared transport path: one attempt counted, exactly one outcome bin
   * incremented, failure logged before throwing so ops see the alert even if
   * the caller swallows the error.
   */
  private async deliver(
    to: string,
    subject: string,
    html: string,
    label: string,
  ): Promise<string> {
    this.mailerAttempts++;

    let messageId: string | undefined;
    let failureReason: string | undefined;
    try {
      const result = await this.client.emails.send({
        from: this.from,
        to,
        subject,
        html,
      });
      if (result.error) {
        failureReason = `Resend API: ${result.error.message}`;
      } else {
        messageId = result.data?.id;
      }
    } catch (error) {
      failureReason = `Network/SDK: ${(error as Error).message}`;
    }

    if (failureReason) {
      this.mailerFailures++;
      this.logger.error(
        `🚨 Mailer send failed (${failureReason}) [to=${to}] — counters: attempts=${this.mailerAttempts}, successes=${this.mailerSuccesses}, failures=${this.mailerFailures}`,
      );
      throw new Error(`Resend transport error: ${failureReason}`);
    }

    this.mailerSuccesses++;
    this.logger.log(
      `📨 ${label} sent to ${to} (id: ${messageId ?? 'unknown'})`,
    );

    if (this.mailerSuccesses % this.counterMilestone === 0) {
      this.logger.log(
        `📊 Mailer counter milestone (every ${this.counterMilestone} successful sends) — attempts=${this.mailerAttempts}, successes=${this.mailerSuccesses}, failures=${this.mailerFailures}`,
      );
    }

    return messageId ?? 'unknown';
  }
}
