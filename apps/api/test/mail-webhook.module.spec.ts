import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ExpressAdapter } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { createHmac } from 'crypto';
import { json } from 'express';
import request = require('supertest');
import { User } from '@domain/user/user.entity';
import { MailWebhookModule } from '@adapters/mail/mail-webhook.module';

/**
 * MYKIN-59 — the module has to boot.
 *
 * The unit spec proves the signature maths and the log lines; this one starts
 * a real Nest application with `MailWebhookModule`, registers the same
 * raw-body middleware `main.ts` uses, and posts an event over HTTP. That is
 * what would have caught a provider the module forgot to declare: the app
 * would fail to compile instead of failing in production when Resend calls.
 *
 * The database is replaced by a stub repository, so no Postgres is needed.
 */

const SECRET_KEY = 'module-boot-signing-key';
const SECRET = `whsec_${Buffer.from(SECRET_KEY).toString('base64')}`;
const WEBHOOK_ID = 'msg_boot';
const ROUTE = '/api/mail/resend/webhook';

const signedHeaders = (payload: string) => {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac('sha256', Buffer.from(SECRET_KEY))
    .update(`${WEBHOOK_ID}.${timestamp}.${payload}`)
    .digest('base64');

  return {
    'svix-id': WEBHOOK_ID,
    'svix-timestamp': timestamp,
    'svix-signature': `v1,${signature}`,
    'content-type': 'application/json',
  };
};

describe('MailWebhookModule (boot)', () => {
  let app: INestApplication;
  const update = jest.fn();

  beforeAll(async () => {
    update.mockResolvedValue({ affected: 1 });

    const moduleRef = await Test.createTestingModule({
      imports: [MailWebhookModule],
    })
      .overrideProvider(getRepositoryToken(User))
      .useValue({ update })
      .overrideProvider(ConfigService)
      .useValue({
        get: (key: string) =>
          key === 'RESEND_WEBHOOK_SECRET' ? SECRET : undefined,
      })
      .compile();

    // `bodyParser: false` mirrors `main.ts`: Nest's default parser would read
    // the stream first and the raw-body middleware would then find it
    // consumed ("stream is not readable"), so the boot test would fail for a
    // reason production does not have.
    app = moduleRef.createNestApplication(new ExpressAdapter(), {
      bodyParser: false,
    });
    // Same two things `main.ts` does for this route: the global prefix and the
    // raw body capture that the Svix signature is computed over.
    app.setGlobalPrefix('/api');
    app.use(
      ROUTE,
      json({
        limit: '100kb',
        verify: (req, _res, buffer) => {
          (req as unknown as { rawBody?: Buffer }).rawBody = Buffer.from(buffer);
        },
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('boots and records a signed bounce over HTTP', async () => {
    const payload = JSON.stringify({
      type: 'email.bounced',
      data: {
        email_id: '4ef9a417-02e9-4d39-ad75-9611e0fcc33c',
        to: ['boot@example.com'],
        bounce: { type: 'Permanent', subType: 'General' },
      },
    });

    await request(app.getHttpServer())
      .post(ROUTE)
      .set(signedHeaders(payload))
      .send(payload)
      .expect(200);

    expect(update).toHaveBeenCalledWith(
      { email: 'boot@example.com' },
      expect.objectContaining({
        emailBouncedAt: expect.any(Date),
        emailBounceType: 'Permanent',
      }),
    );
  });

  it('answers 401 on the running app when the signature is missing', async () => {
    update.mockClear();

    await request(app.getHttpServer())
      .post(ROUTE)
      .set('content-type', 'application/json')
      .send(JSON.stringify({ type: 'email.delivered', data: { to: ['x@y.z'] } }))
      .expect(401);

    expect(update).not.toHaveBeenCalled();
  });
});
