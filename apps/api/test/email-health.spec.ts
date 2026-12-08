import { NotFoundException } from '@nestjs/common';
import { EmailHealthService } from '@application/superadmin/email-health.service';
import { EmailHealthController } from '@adapters/superadmin/http/email-health.controller';
import { EmailHealthRepository } from '@adapters/superadmin/persistence/email-health.repository';
import { ROLES_KEY } from '@infrastructure/auth/decorators/roles.decorator';

const repositoryWith = (rows: any[], counts?: any, accountId: number | null = 7) =>
  ({
    findAccountsWithIssues: jest.fn().mockResolvedValue(rows),
    countIssues: jest
      .fn()
      .mockResolvedValue(counts ?? { bounced: 0, complained: 0, accounts: 0 }),
    findAccountId: jest.fn().mockResolvedValue(accountId),
    clearBounce: jest.fn().mockResolvedValue(undefined),
    disableMarketing: jest.fn().mockResolvedValue(undefined),
  } as unknown as EmailHealthRepository);

const account = (overrides: Record<string, unknown> = {}) => ({
  id: 7,
  email: 'ana@example.com',
  name: 'Ana',
  surname: 'Ruiz',
  bouncedAt: new Date('2026-12-07T10:00:00.000Z'),
  bounceType: 'Permanent',
  complainedAt: null,
  marketingEmails: true,
  campaignSubject: null,
  ...overrides,
});

describe('EmailHealthService', () => {
  it('returns the counters the backoffice shows on top of the list', async () => {
    const repository = repositoryWith([account()], {
      bounced: 3,
      complained: 1,
      accounts: 4,
    });

    const report = await new EmailHealthService(repository).getReport();

    expect(report.counts).toEqual({ bounced: 3, complained: 1, accounts: 4 });
    expect(report.accounts).toHaveLength(1);
  });

  it('serialises the dates the webhook stamped', async () => {
    const repository = repositoryWith([
      account({
        bouncedAt: '2026-12-07T10:00:00.000Z',
        complainedAt: new Date('2026-12-06T08:30:00.000Z'),
      }),
    ]);

    const [row] = (
      await new EmailHealthService(repository).getReport()
    ).accounts;

    expect(row.bouncedAt).toBe('2026-12-07T10:00:00.000Z');
    expect(row.complainedAt).toBe('2026-12-06T08:30:00.000Z');
    expect(row.bounceType).toBe('Permanent');
  });

  it('names the campaign behind the bounce', async () => {
    const repository = repositoryWith([
      account({ campaignSubject: 'Novedades de diciembre' }),
    ]);

    const [row] = (
      await new EmailHealthService(repository).getReport()
    ).accounts;

    expect(row.lastCampaign).toBe('Novedades de diciembre');
  });

  it('leaves the campaign empty when the mail was not a campaign', async () => {
    const repository = repositoryWith([
      account({ complainedAt: new Date(), campaignSubject: null }),
    ]);

    const [row] = (
      await new EmailHealthService(repository).getReport()
    ).accounts;

    expect(row.lastCampaign).toBeNull();
  });

  it('keeps an account without a bounce readable', async () => {
    const repository = repositoryWith([
      account({
        bouncedAt: null,
        bounceType: null,
        complainedAt: new Date('2026-12-06T08:30:00.000Z'),
        marketingEmails: false,
        surname: null,
      }),
    ]);

    const [row] = (
      await new EmailHealthService(repository).getReport()
    ).accounts;

    expect(row).toEqual({
      id: 7,
      email: 'ana@example.com',
      name: 'Ana',
      surname: null,
      bouncedAt: null,
      bounceType: null,
      complainedAt: '2026-12-06T08:30:00.000Z',
      marketingEmails: false,
      lastCampaign: null,
    });
  });

  it('treats a missing settings row as marketing off', async () => {
    const repository = repositoryWith([
      account({ marketingEmails: null as unknown as boolean }),
    ]);

    const [row] = (
      await new EmailHealthService(repository).getReport()
    ).accounts;

    expect(row.marketingEmails).toBe(false);
  });

  it('reads both queries at once so the counters match the list', async () => {
    const repository = repositoryWith([], {
      bounced: 0,
      complained: 0,
      accounts: 0,
    });

    await new EmailHealthService(repository).getReport();

    expect(repository.findAccountsWithIssues).toHaveBeenCalledTimes(1);
    expect(repository.countIssues).toHaveBeenCalledTimes(1);
  });
});

describe('EmailHealthService — operator actions', () => {
  it('clears the bounce of an existing account', async () => {
    const repository = repositoryWith([]);

    await expect(
      new EmailHealthService(repository).clearBounce(7),
    ).resolves.toEqual({ ok: true, id: 7 });
    expect(repository.clearBounce).toHaveBeenCalledWith(7);
  });

  it('turns marketing off without touching account mail', async () => {
    const repository = repositoryWith([]);

    await expect(
      new EmailHealthService(repository).optOutMarketing(7),
    ).resolves.toEqual({ ok: true, id: 7 });
    expect(repository.disableMarketing).toHaveBeenCalledWith(7);
    // The bounce flag is a different fact: opting out must not silently
    // "clean" it as well.
    expect(repository.clearBounce).not.toHaveBeenCalled();
  });

  it('answers 404 instead of writing when the account is gone', async () => {
    const repository = repositoryWith([], undefined, null);
    const service = new EmailHealthService(repository);

    await expect(service.clearBounce(99)).rejects.toThrow(NotFoundException);
    await expect(service.optOutMarketing(99)).rejects.toThrow(NotFoundException);
    expect(repository.clearBounce).not.toHaveBeenCalled();
    expect(repository.disableMarketing).not.toHaveBeenCalled();
  });
});

describe('EmailHealthController', () => {
  it('is superadmin-only', () => {
    // The guard reads this metadata; dropping it would open a per-account
    // route to every logged-in user.
    expect(Reflect.getMetadata(ROLES_KEY, EmailHealthController)).toEqual([
      'superadmin',
    ]);
  });

  it('delegates to the service', async () => {
    const report = { counts: {}, accounts: [] };
    const service = {
      getReport: jest.fn().mockResolvedValue(report),
      clearBounce: jest.fn().mockResolvedValue({ ok: true, id: 3 }),
      optOutMarketing: jest.fn().mockResolvedValue({ ok: true, id: 3 }),
    } as unknown as EmailHealthService;
    const controller = new EmailHealthController(service);

    await expect(controller.getReport()).resolves.toBe(report);
    await expect(controller.clearBounce(3)).resolves.toEqual({ ok: true, id: 3 });
    await expect(controller.optOutMarketing(3)).resolves.toEqual({
      ok: true,
      id: 3,
    });
    expect(service.clearBounce).toHaveBeenCalledWith(3);
    expect(service.optOutMarketing).toHaveBeenCalledWith(3);
  });
});
