import { Injectable } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import { LoggingService } from '@infrastructure/log/logger.service';
import { UserRepositoryImpl } from '@adapters/user/persistence/user.repository';
import { EmailCampaignDeliveriesRepository } from '@adapters/superadmin/persistence/email-campaign-deliveries.repository';

/**
 * How old a signed webhook may be before it is refused. Resend retries a
 * delivery for up to 24 h, so the window cannot be tiny; 5 minutes is the
 * value Svix documents and it is enough to make a captured request useless
 * for a replay on its own.
 */
export const RESEND_SIGNATURE_TOLERANCE_SECONDS = 5 * 60;

/** The `svix-*` headers Resend sends with every event. */
export interface ResendSignatureHeaders {
  id?: string | null;
  timestamp?: string | null;
  signature?: string | null;
}

export interface ResendWebhookEvent {
  type?: string;
  created_at?: string;
  data?: {
    email_id?: string;
    to?: string[] | string;
    from?: string;
    subject?: string;
    bounce?: {
      type?: string;
      subType?: string;
      message?: string;
    };
    [key: string]: unknown;
  };
}

/**
 * Resend signs webhooks with Svix: the secret is `whsec_<base64>`, the signed
 * content is `<id>.<timestamp>.<raw body>` and the signature travels as
 * `v1,<base64 hmac>`. An event may carry several space-separated signatures
 * during a secret rotation, so any matching `v1` entry is accepted.
 *
 * The payload must be the exact bytes Resend sent. Re-serialising the parsed
 * JSON changes key order and escaping, which is why the route keeps the raw
 * body (see `main.ts`).
 *
 * There is no dependency on the Svix SDK: the whole scheme is one HMAC, and a
 * mail webhook is not the place to add a package that runs on every request.
 */
export function verifyResendSignature({
  id,
  timestamp,
  signature,
  payload,
  secret,
  now = new Date(),
  toleranceSeconds = RESEND_SIGNATURE_TOLERANCE_SECONDS,
}: ResendSignatureHeaders & {
  payload: Buffer | string;
  secret: string;
  now?: Date;
  toleranceSeconds?: number;
}): boolean {
  if (!id || !timestamp || !signature) return false;
  if (!secret.startsWith('whsec_')) return false;

  const sentAt = Number(timestamp);
  if (!Number.isFinite(sentAt)) return false;
  if (Math.abs(now.getTime() / 1000 - sentAt) > toleranceSeconds) return false;

  const key = Buffer.from(secret.slice('whsec_'.length), 'base64');
  if (key.length === 0) return false;

  const expected = createHmac('sha256', key)
    .update(`${id}.${timestamp}.`)
    .update(payload)
    .digest();

  return signature.split(' ').some((entry) => {
    const [version, value] = entry.split(',');
    if (version !== 'v1' || !value) return false;
    const received = Buffer.from(value, 'base64');
    // timingSafeEqual throws on different lengths, and comparing lengths
    // first leaks nothing an attacker does not already control.
    return (
      received.length === expected.length &&
      timingSafeEqual(received, expected)
    );
  });
}

/**
 * Turns a verified Resend event into the log line ops needs and, for the
 * events that describe a broken mailbox, into the account's own record.
 *
 * Delivery problems used to be invisible: the mailer logged what it handed to
 * Resend, but a bounce or a spam complaint after that point reached nobody.
 * Bounces and complaints log above `info` so a failing sender domain shows up
 * in `logs/error.log` instead of being buried in a success stream, and they
 * also stamp the user row (11.5) so the profile carries the same fact.
 *
 * A database failure never fails the webhook: Resend would retry an event that
 * we already read, and the log line is the fallback record.
 */
@Injectable()
export class ResendWebhookService {
  constructor(
    private readonly logger: LoggingService,
    private readonly users: UserRepositoryImpl,
    private readonly deliveries: EmailCampaignDeliveriesRepository,
  ) {}

  async handle(event: ResendWebhookEvent): Promise<{ handled: boolean }> {
    const type = event?.type ?? '';
    const recipients = this.recipients(event);
    const recipient = recipients.join(', ') || 'unknown recipient';
    const emailId = event?.data?.email_id ?? 'unknown';

    if (!type.startsWith('email.')) {
      this.logger.log(
        `📭 Resend webhook ignored (type: ${type || 'unknown'}, id: ${emailId})`,
      );
      return { handled: false };
    }

    switch (type) {
      case 'email.bounced': {
        const bounce = event.data?.bounce;
        this.logger.warn(
          `⚠️ Resend bounce (${bounce?.type ?? 'unknown'}/${bounce?.subType ?? 'unknown'}) for ${recipient} (id: ${emailId}) — ${bounce?.message ?? 'no detail'}`,
        );
        await this.markBounce(
          recipients,
          bounce?.type,
          await this.campaignFor(emailId),
        );
        break;
      }
      case 'email.complained':
        this.logger.error(
          `🚨 Resend spam complaint from ${recipient} (id: ${emailId}) — stop marketing mail to this address`,
        );
        await this.markComplaint(recipients, await this.campaignFor(emailId));
        break;
      case 'email.delivery_delayed':
        this.logger.warn(
          `⏳ Resend delivery delayed for ${recipient} (id: ${emailId})`,
        );
        break;
      case 'email.delivered':
        this.logger.log(
          `✅ Resend delivered to ${recipient} (id: ${emailId})`,
        );
        await this.clearBounce(recipients);
        break;
      default:
        this.logger.log(
          `📨 Resend event ${type} for ${recipient} (id: ${emailId})`,
        );
    }

    return { handled: true };
  }

  /**
   * Which campaign this message belonged to (11.8).
   *
   * Exact on the Resend message id: a password reset that bounces must not be
   * blamed on whatever campaign last went to that address. A lookup failure
   * records the issue without a campaign instead of dropping the event.
   */
  private async campaignFor(emailId: string): Promise<number | null> {
    if (!emailId || emailId === 'unknown') return null;
    try {
      return await this.deliveries.findCampaignByMessageId(emailId);
    } catch (error) {
      this.logger.error(
        `Could not resolve the campaign of mail ${emailId}: ${(error as Error).message}`,
      );
      return null;
    }
  }

  private async markBounce(
    recipients: string[],
    bounceType: string | undefined,
    campaignId: number | null,
  ): Promise<void> {
    const at = new Date();
    for (const email of recipients) {
      try {
        await this.users.markEmailIssue(email, {
          bouncedAt: at,
          bounceType: bounceType ?? null,
          campaignId,
        });
      } catch (error) {
        this.logger.error(
          `Could not record bounce for ${email}: ${(error as Error).message}`,
        );
      }
    }
  }

  private async markComplaint(
    recipients: string[],
    campaignId: number | null,
  ): Promise<void> {
    const at = new Date();
    for (const email of recipients) {
      try {
        await this.users.markEmailIssue(email, { complainedAt: at, campaignId });
      } catch (error) {
        this.logger.error(
          `Could not record complaint for ${email}: ${(error as Error).message}`,
        );
      }
    }
  }

  private async clearBounce(recipients: string[]): Promise<void> {
    for (const email of recipients) {
      try {
        await this.users.clearEmailBounce(email);
      } catch (error) {
        this.logger.error(
          `Could not clear bounce for ${email}: ${(error as Error).message}`,
        );
      }
    }
  }

  private recipients(event: ResendWebhookEvent): string[] {
    const to = event?.data?.to;
    if (Array.isArray(to)) return to.filter(Boolean);
    return to ? [to] : [];
  }
}
