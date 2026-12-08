import { createHmac } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { LoggingService } from '@infrastructure/log/logger.service';
import { UserRepositoryImpl } from '@adapters/user/persistence/user.repository';
import { EmailCampaignDeliveriesRepository } from '@adapters/superadmin/persistence/email-campaign-deliveries.repository';
import {
  ResendWebhookService,
  verifyResendSignature,
  type ResendWebhookEvent,
} from '@application/mail/resend-webhook.service';
import { ResendWebhookController } from '@adapters/mail/http/resend-webhook.controller';

/**
 * Resend delivery webhook (MYKIN-59).
 *
 * The route is public, so these tests are the only thing standing between an
 * unauthenticated POST and a forged bounce landing in the logs: they sign the
 * body the way Svix does, then prove a tampered body, a stale timestamp, a
 * wrong secret and a missing secret are all refused before anything is logged
 * or written to an account.
 */

const SECRET_KEY = 'a-test-svix-signing-key';
const SECRET = `whsec_${Buffer.from(SECRET_KEY).toString('base64')}`;
const WEBHOOK_ID = 'msg_2abc';
const nowSeconds = () => Math.floor(Date.now() / 1000);

const sign = (id: string, timestamp: string, payload: string): string =>
  createHmac('sha256', Buffer.from(SECRET_KEY))
    .update(`${id}.${timestamp}.${payload}`)
    .digest('base64');

const signEvent = (payload: string) => {
  const timestamp = String(nowSeconds());
  return {
    id: WEBHOOK_ID,
    timestamp,
    signature: `v1,${sign(WEBHOOK_ID, timestamp, payload)}`,
    payload,
  };
};

const bouncedEvent = (to = 'someone@example.com'): ResendWebhookEvent => ({
  type: 'email.bounced',
  created_at: '2026-12-08T09:00:00.000Z',
  data: {
    email_id: '4ef9a417-02e9-4d39-ad75-9611e0fcc33c',
    to: [to],
    bounce: { type: 'Permanent', subType: 'General', message: 'mailbox full' },
  },
});

describe('verifyResendSignature', () => {
  const payload = JSON.stringify(bouncedEvent());

  it('accepts a signature produced over the exact body', () => {
    expect(
      verifyResendSignature({ ...signEvent(payload), secret: SECRET }),
    ).toBe(true);
  });

  it('rejects a body that changed after signing', () => {
    const signed = signEvent(payload);
    const tampered = payload.replace(
      'someone@example.com',
      'attacker@example.com',
    );

    expect(
      verifyResendSignature({ ...signed, payload: tampered, secret: SECRET }),
    ).toBe(false);
  });

  it('rejects a replay older than the tolerance window', () => {
    const timestamp = String(nowSeconds() - 6 * 60);

    expect(
      verifyResendSignature({
        id: WEBHOOK_ID,
        timestamp,
        signature: `v1,${sign(WEBHOOK_ID, timestamp, payload)}`,
        payload,
        secret: SECRET,
      }),
    ).toBe(false);
  });

  it('accepts the valid entry when a rotation sends several signatures', () => {
    const timestamp = String(nowSeconds());
    const valid = sign(WEBHOOK_ID, timestamp, payload);

    expect(
      verifyResendSignature({
        id: WEBHOOK_ID,
        timestamp,
        signature: `v1,${Buffer.from('old').toString('base64')} v1,${valid}`,
        payload,
        secret: SECRET,
      }),
    ).toBe(true);
  });

  it('rejects a secret that is not a Svix whsec_ value', () => {
    const signed = signEvent(payload);

    expect(verifyResendSignature({ ...signed, secret: SECRET_KEY })).toBe(
      false,
    );
  });

  it('rejects an unsigned request', () => {
    expect(
      verifyResendSignature({ payload, secret: SECRET, id: WEBHOOK_ID }),
    ).toBe(false);
  });
});

describe('ResendWebhookController', () => {
  let logger: jest.Mocked<LoggingService>;
  let users: { markEmailIssue: jest.Mock; clearEmailBounce: jest.Mock };
  let deliveries: { findCampaignByMessageId: jest.Mock };
  let service: ResendWebhookService;

  const controllerWith = (secret?: string) =>
    new ResendWebhookController(
      { get: jest.fn(() => secret) } as unknown as ConfigService,
      service,
    );

  beforeEach(() => {
    logger = {
      log: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    } as unknown as jest.Mocked<LoggingService>;
    users = {
      markEmailIssue: jest.fn().mockResolvedValue(undefined),
      clearEmailBounce: jest.fn().mockResolvedValue(undefined),
    };
    deliveries = { findCampaignByMessageId: jest.fn().mockResolvedValue(null) };
    service = new ResendWebhookService(
      logger,
      users as unknown as UserRepositoryImpl,
      deliveries as unknown as EmailCampaignDeliveriesRepository,
    );
  });

  it('answers 503 when no signing secret is configured, logging nothing', async () => {
    const payload = JSON.stringify(bouncedEvent());
    const signed = signEvent(payload);

    await expect(
      controllerWith(undefined).handle(
        { rawBody: Buffer.from(payload) } as never,
        signed.id,
        signed.timestamp,
        signed.signature,
      ),
    ).rejects.toThrow(/RESEND_WEBHOOK_SECRET/);
    expect(logger.warn).not.toHaveBeenCalled();
    expect(users.markEmailIssue).not.toHaveBeenCalled();
  });

  it('answers 401 on a forged signature, logging nothing', async () => {
    const payload = JSON.stringify(bouncedEvent());
    const timestamp = String(nowSeconds());

    await expect(
      controllerWith(SECRET).handle(
        { rawBody: Buffer.from(payload) } as never,
        WEBHOOK_ID,
        timestamp,
        `v1,${Buffer.from('forged').toString('base64')}`,
      ),
    ).rejects.toThrow(/Invalid Resend signature/);
    expect(logger.warn).not.toHaveBeenCalled();
    expect(logger.error).not.toHaveBeenCalled();
    expect(users.markEmailIssue).not.toHaveBeenCalled();
  });

  it('logs a bounce and stamps the account when the signature is valid', async () => {
    const payload = JSON.stringify(bouncedEvent());
    const signed = signEvent(payload);

    const result = await controllerWith(SECRET).handle(
      { rawBody: Buffer.from(payload) } as never,
      signed.id,
      signed.timestamp,
      signed.signature,
    );

    expect(result).toEqual({ received: true });
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('Resend bounce (Permanent/General)'),
    );
    expect(users.markEmailIssue).toHaveBeenCalledWith('someone@example.com', {
      bouncedAt: expect.any(Date),
      bounceType: 'Permanent',
      campaignId: null,
    });
  });

  it('attributes the bounce to the campaign Resend delivered it for', async () => {
    deliveries.findCampaignByMessageId.mockResolvedValue(42);
    const payload = JSON.stringify(bouncedEvent());
    const signed = signEvent(payload);

    await controllerWith(SECRET).handle(
      { rawBody: Buffer.from(payload) } as never,
      signed.id,
      signed.timestamp,
      signed.signature,
    );

    expect(deliveries.findCampaignByMessageId).toHaveBeenCalledWith(
      '4ef9a417-02e9-4d39-ad75-9611e0fcc33c',
    );
    expect(users.markEmailIssue).toHaveBeenCalledWith('someone@example.com', {
      bouncedAt: expect.any(Date),
      bounceType: 'Permanent',
      campaignId: 42,
    });
  });

  it('logs a complaint at error level and stamps it on the account', async () => {
    const payload = JSON.stringify({
      ...bouncedEvent('angry@example.com'),
      type: 'email.complained',
    });
    const signed = signEvent(payload);

    await controllerWith(SECRET).handle(
      { rawBody: Buffer.from(payload) } as never,
      signed.id,
      signed.timestamp,
      signed.signature,
    );

    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining('Resend spam complaint from angry@example.com'),
    );
    expect(users.markEmailIssue).toHaveBeenCalledWith('angry@example.com', {
      complainedAt: expect.any(Date),
      campaignId: null,
    });
  });

  it('clears a previous bounce when the address accepts mail again', async () => {
    const payload = JSON.stringify({
      ...bouncedEvent('ok@example.com'),
      type: 'email.delivered',
    });
    const signed = signEvent(payload);

    await controllerWith(SECRET).handle(
      { rawBody: Buffer.from(payload) } as never,
      signed.id,
      signed.timestamp,
      signed.signature,
    );

    expect(logger.log).toHaveBeenCalledWith(
      expect.stringContaining('Resend delivered to ok@example.com'),
    );
    expect(users.clearEmailBounce).toHaveBeenCalledWith('ok@example.com');
  });
});

describe('ResendWebhookService', () => {
  let logger: jest.Mocked<LoggingService>;
  let users: { markEmailIssue: jest.Mock; clearEmailBounce: jest.Mock };
  let deliveries: { findCampaignByMessageId: jest.Mock };
  let service: ResendWebhookService;

  beforeEach(() => {
    logger = {
      log: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    } as unknown as jest.Mocked<LoggingService>;
    users = {
      markEmailIssue: jest.fn().mockResolvedValue(undefined),
      clearEmailBounce: jest.fn().mockResolvedValue(undefined),
    };
    deliveries = { findCampaignByMessageId: jest.fn().mockResolvedValue(null) };
    service = new ResendWebhookService(
      logger,
      users as unknown as UserRepositoryImpl,
      deliveries as unknown as EmailCampaignDeliveriesRepository,
    );
  });

  it('records the bounce without a campaign when the lookup fails', async () => {
    deliveries.findCampaignByMessageId.mockRejectedValueOnce(
      new Error('db down'),
    );

    await expect(service.handle(bouncedEvent())).resolves.toEqual({
      handled: true,
    });
    expect(users.markEmailIssue).toHaveBeenCalledWith('someone@example.com', {
      bouncedAt: expect.any(Date),
      bounceType: 'Permanent',
      campaignId: null,
    });
    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining('Could not resolve the campaign'),
    );
  });

  it('does not look up a campaign for an event without a message id', async () => {
    const payload = {
      type: 'email.complained',
      data: { to: ['noid@example.com'], email_id: 'unknown' },
    } as ResendWebhookEvent;

    await service.handle(payload);

    expect(deliveries.findCampaignByMessageId).not.toHaveBeenCalled();
    expect(users.markEmailIssue).toHaveBeenCalledWith('noid@example.com', {
      complainedAt: expect.any(Date),
      campaignId: null,
    });
  });

  it('ignores events that are not about an email', async () => {
    expect(await service.handle({ type: 'contact.created' })).toEqual({
      handled: false,
    });
    expect(logger.log).toHaveBeenCalledWith(
      expect.stringContaining('Resend webhook ignored'),
    );
  });

  it('never throws on an event without data', async () => {
    await expect(service.handle({ type: 'email.delivered' })).resolves.toEqual({
      handled: true,
    });
    expect(logger.log).toHaveBeenCalledWith(
      expect.stringContaining('unknown recipient'),
    );
  });

  it('keeps the webhook successful when the account update fails', async () => {
    users.markEmailIssue.mockRejectedValueOnce(new Error('db down'));

    await expect(
      service.handle(bouncedEvent('late@example.com')),
    ).resolves.toEqual({ handled: true });
    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining('Could not record bounce for late@example.com'),
    );
  });
});
