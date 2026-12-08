import { ConflictException, NotFoundException } from '@nestjs/common';
import { EmailCampaignService } from '@application/superadmin/email-campaign.service';
import { EmailCampaign } from '@domain/superadmin/email-campaign.entity';
import { EmailCampaignRecipientsRepository } from '@adapters/superadmin/persistence/email-campaign-recipients.repository';
import { EmailCampaignDeliveriesRepository } from '@adapters/superadmin/persistence/email-campaign-deliveries.repository';
import { ResendMailerService } from '@infrastructure/mail/resend-mailer.service';
import { LoggingService } from '@infrastructure/log/logger.service';

/**
 * 5.2 — campaigns are the first email flow that sends to a set of accounts.
 * These tests pin the parts that go wrong easily: a manual send must not
 * deliver twice, a failed address must not abort the rest, and the scheduled
 * dispatcher must only claim rows it actually won.
 */
const campaign = (overrides: Partial<EmailCampaign> = {}): EmailCampaign =>
  ({
    id: 1,
    subject: 'Novedades de diciembre',
    body: 'Hola:\n\nTenemos algo nuevo.\n\nEl equipo.',
    status: 'draft',
    scheduledAt: null,
    sentAt: null,
    subjectEn: null,
    bodyEn: null,
    sendingStartedAt: null,
    recipients: 0,
    failures: 0,
    createdAt: new Date('2026-12-01T10:00:00Z'),
    updatedAt: new Date('2026-12-01T10:00:00Z'),
    ...overrides,
  }) as EmailCampaign;

const makeRepo = (rows: EmailCampaign[] = []) => {
  const stored = rows.map((row) => ({ ...row }));
  const queryBuilder = {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    getMany: jest.fn(async () =>
      stored.filter((row) => row.status === 'scheduled'),
    ),
  };

  return {
    findOne: jest.fn(
      async ({ where }: { where: { id: number } }) =>
        stored.find((row) => row.id === where.id) ?? null,
    ),
    find: jest.fn(async () => stored),
    create: jest.fn((row: Partial<EmailCampaign>) => row as EmailCampaign),
    save: jest.fn(async (row: EmailCampaign) => {
      const index = stored.findIndex((entry) => entry.id === row.id);
      if (index >= 0) stored[index] = row;
      else stored.push(row);
      return row;
    }),
    delete: jest.fn(async () => ({ affected: 1 })),
    update: jest.fn(async () => ({ affected: 1 })),
    createQueryBuilder: jest.fn(() => queryBuilder),
    stored,
    queryBuilder,
  };
};

const buildService = (
  repo: ReturnType<typeof makeRepo>,
  recipients: { userId?: number | null; email: string; locale?: string }[] = [
    { email: 'one@example.com' },
    { email: 'two@example.com' },
  ],
) => {
  const mailer = {
    sendCampaign: jest.fn(async () => 'msg-id'),
    usesTestSender: jest.fn(() => false),
  };
  const logging = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
  const recipientsRepo = {
    findMarketingOptIns: jest.fn(async () => recipients),
  };
  const deliveries = {
    record: jest.fn(async () => undefined),
  };

  const service = new EmailCampaignService(
    repo as unknown as ConstructorParameters<typeof EmailCampaignService>[0],
    recipientsRepo as unknown as EmailCampaignRecipientsRepository,
    deliveries as unknown as EmailCampaignDeliveriesRepository,
    mailer as unknown as ResendMailerService,
    logging as unknown as LoggingService,
  );

  return { service, mailer, recipientsRepo, deliveries, logging };
};

describe('EmailCampaignService', () => {
  it('creates a draft when there is no schedule and a scheduled campaign when there is', async () => {
    const repo = makeRepo();
    const { service } = buildService(repo);

    const draft = await service.create({
      subject: '  Hola  ',
      body: '  Cuerpo  ',
    });
    expect(draft.status).toBe('draft');
    expect(draft.subject).toBe('Hola');
    expect(draft.scheduledAt).toBeNull();

    const scheduled = await service.create({
      subject: 'Programada',
      body: 'Cuerpo',
      scheduledAt: '2026-12-10T09:00:00.000Z',
    });
    expect(scheduled.status).toBe('scheduled');
    expect(scheduled.scheduledAt?.toISOString()).toBe(
      '2026-12-10T09:00:00.000Z',
    );
  });

  it('sends a draft to every marketing opt-in and stores the delivery counts', async () => {
    const repo = makeRepo([campaign()]);
    const { service, mailer } = buildService(repo);

    const sent = await service.sendNow(1);

    expect(mailer.sendCampaign).toHaveBeenCalledTimes(2);
    expect(mailer.sendCampaign).toHaveBeenCalledWith(
      'one@example.com',
      'Novedades de diciembre',
      'Hola:\n\nTenemos algo nuevo.\n\nEl equipo.',
      'es',
    );
    expect(sent.status).toBe('sent');
    expect(sent.recipients).toBe(2);
    expect(sent.failures).toBe(0);
    expect(sent.sentAt).toBeInstanceOf(Date);
  });

  it('records which campaign reached each address', async () => {
    const repo = makeRepo([campaign()]);
    const { service, deliveries } = buildService(repo, [
      { userId: 11, email: 'one@example.com' },
      { userId: null, email: 'gone@example.com' },
    ]);

    await service.sendNow(1);

    expect(deliveries.record).toHaveBeenCalledTimes(2);
    expect(deliveries.record).toHaveBeenNthCalledWith(1, {
      campaignId: 1,
      userId: 11,
      email: 'one@example.com',
      providerMessageId: 'msg-id',
    });
    expect(deliveries.record).toHaveBeenNthCalledWith(2, {
      campaignId: 1,
      userId: null,
      email: 'gone@example.com',
      providerMessageId: 'msg-id',
    });
  });

  it('does not count a delivered email as failed when its record cannot be written', async () => {
    const repo = makeRepo([campaign()]);
    const { service, deliveries, logging } = buildService(repo);
    deliveries.record.mockRejectedValue(new Error('db down'));

    const sent = await service.sendNow(1);

    expect(sent.recipients).toBe(2);
    expect(sent.failures).toBe(0);
    expect(logging.warn).toHaveBeenCalledWith(
      expect.stringContaining('Could not record delivery of campaign 1'),
    );
  });

  it('counts a failed address without aborting the rest of the campaign', async () => {
    const repo = makeRepo([campaign()]);
    const { service, mailer } = buildService(repo);
    mailer.sendCampaign
      .mockRejectedValueOnce(new Error('mailbox full'))
      .mockResolvedValueOnce('msg-2');

    const sent = await service.sendNow(1);

    expect(sent.status).toBe('sent');
    expect(sent.recipients).toBe(1);
    expect(sent.failures).toBe(1);
  });

  it('refuses to edit or resend a campaign that already went out', async () => {
    const repo = makeRepo([campaign({ status: 'sent', sentAt: new Date() })]);
    const { service, mailer } = buildService(repo);

    await expect(
      service.update(1, { subject: 'Otro asunto' }),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(service.sendNow(1)).rejects.toBeInstanceOf(ConflictException);
    expect(mailer.sendCampaign).not.toHaveBeenCalled();
  });

  it('keeps a sent campaign as delivery history', async () => {
    const repo = makeRepo([campaign({ status: 'sent' })]);
    const { service } = buildService(repo);

    await expect(service.remove(1)).rejects.toBeInstanceOf(ConflictException);
    expect(repo.delete).not.toHaveBeenCalled();
  });

  it('does not delete a campaign while it is being sent', async () => {
    const repo = makeRepo([campaign({ status: 'sending' })]);
    const { service } = buildService(repo);

    await expect(service.remove(1)).rejects.toBeInstanceOf(ConflictException);
    expect(repo.delete).not.toHaveBeenCalled();
  });

  it('throws 404 for a campaign that does not exist', async () => {
    const { service } = buildService(makeRepo());

    await expect(service.sendNow(99)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('dispatches only the campaigns it won the claim for', async () => {
    const repo = makeRepo([
      campaign({ id: 1, status: 'scheduled', scheduledAt: new Date() }),
      campaign({ id: 2, status: 'scheduled', scheduledAt: new Date() }),
    ]);
    const { service, mailer } = buildService(repo);
    // Another tick claimed campaign 2 between the read and the update.
    repo.update
      .mockResolvedValueOnce({ affected: 1 })
      .mockResolvedValueOnce({ affected: 0 });

    const dispatched = await service.dispatchDue(new Date());

    expect(dispatched).toBe(1);
    expect(mailer.sendCampaign).toHaveBeenCalledTimes(2);
    expect(repo.stored.find((row) => row.id === 1)?.status).toBe('sent');
    expect(repo.stored.find((row) => row.id === 2)?.status).toBe('scheduled');
  });

  it('refuses to send from the Resend test sender', async () => {
    const repo = makeRepo([campaign()]);
    const { service, mailer } = buildService(repo);
    mailer.usesTestSender.mockReturnValue(true);

    await expect(service.sendNow(1)).rejects.toBeInstanceOf(ConflictException);

    expect(repo.update).not.toHaveBeenCalled();
    expect(mailer.sendCampaign).not.toHaveBeenCalled();
    // The draft stays a draft: nothing was claimed or half-marked.
    expect(repo.stored[0].status).toBe('draft');
  });

  it('leaves due campaigns scheduled while the sender is the test address', async () => {
    const repo = makeRepo([
      campaign({ status: 'scheduled', scheduledAt: new Date() }),
    ]);
    const { service, mailer, logging } = buildService(repo);
    mailer.usesTestSender.mockReturnValue(true);

    await expect(service.dispatchDue(new Date())).resolves.toBe(0);

    expect(repo.update).not.toHaveBeenCalled();
    expect(mailer.sendCampaign).not.toHaveBeenCalled();
    expect(repo.stored[0].status).toBe('scheduled');
    expect(logging.error).toHaveBeenCalledWith(
      expect.stringContaining('MAIL_FROM is still the Resend test sender'),
    );
  });

  it('sends the English copy to accounts whose locale is English', async () => {
    const repo = makeRepo([
      campaign({
        subjectEn: 'December news',
        bodyEn: 'Hello!\n\nSomething new.',
      }),
    ]);
    const { service, mailer } = buildService(repo, [
      { email: 'en@example.com', locale: 'en-US' },
      { email: 'es@example.com', locale: 'es-CO' },
    ]);

    await service.sendNow(1);

    expect(mailer.sendCampaign).toHaveBeenNthCalledWith(
      1,
      'en@example.com',
      'December news',
      'Hello!\n\nSomething new.',
      'en',
    );
    expect(mailer.sendCampaign).toHaveBeenNthCalledWith(
      2,
      'es@example.com',
      'Novedades de diciembre',
      'Hola:\n\nTenemos algo nuevo.\n\nEl equipo.',
      'es',
    );
  });

  it('falls back to the default copy when the campaign has no English version', async () => {
    const repo = makeRepo([campaign()]);
    const { service, mailer } = buildService(repo, [
      { email: 'en@example.com', locale: 'en-US' },
    ]);

    await service.sendNow(1);

    expect(mailer.sendCampaign).toHaveBeenCalledWith(
      'en@example.com',
      'Novedades de diciembre',
      'Hola:\n\nTenemos algo nuevo.\n\nEl equipo.',
      'en',
    );
  });

  it('releases a campaign abandoned in sending only after the cooldown', async () => {
    const repo = makeRepo([
      campaign({
        id: 1,
        status: 'sending',
        scheduledAt: null,
        sendingStartedAt: new Date(Date.now() - 20 * 60 * 1000),
      }),
    ]);
    const { service } = buildService(repo);

    const released = await service.releaseStuck(1);

    expect(released.status).toBe('draft');
    expect(released.sendingStartedAt).toBeNull();
    expect(released.recipients).toBe(0);
  });

  it('keeps a scheduled campaign scheduled when it is released', async () => {
    const scheduledAt = new Date(Date.now() + 60 * 60 * 1000);
    const repo = makeRepo([
      campaign({
        status: 'sending',
        scheduledAt,
        sendingStartedAt: new Date(Date.now() - 30 * 60 * 1000),
      }),
    ]);
    const { service } = buildService(repo);

    const released = await service.releaseStuck(1);

    expect(released.status).toBe('scheduled');
    expect(released.scheduledAt).toBe(scheduledAt);
  });

  it('refuses to release a send that may still be running', async () => {
    const repo = makeRepo([
      campaign({
        status: 'sending',
        sendingStartedAt: new Date(Date.now() - 60 * 1000),
      }),
    ]);
    const { service } = buildService(repo);

    await expect(service.releaseStuck(1)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('refuses to release a campaign that is not sending', async () => {
    const repo = makeRepo([campaign()]);
    const { service } = buildService(repo);

    await expect(service.releaseStuck(1)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('marks a campaign with no opt-ins as sent with zero recipients', async () => {
    const repo = makeRepo([campaign()]);
    const { service, mailer } = buildService(repo, []);

    const sent = await service.sendNow(1);

    expect(mailer.sendCampaign).not.toHaveBeenCalled();
    expect(sent.status).toBe('sent');
    expect(sent.recipients).toBe(0);
  });
});
