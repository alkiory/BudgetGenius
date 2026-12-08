import { EmailHealthService } from '@application/superadmin/email-health.service';
import { EmailHealthController } from '@adapters/superadmin/http/email-health.controller';
import { EmailHealthRepository } from '@adapters/superadmin/persistence/email-health.repository';
import { ROLES_KEY } from '@infrastructure/auth/decorators/roles.decorator';

const repositoryWith = (rows: any[], counts?: any) =>
  ({
    findAccountsWithIssues: jest.fn().mockResolvedValue(rows),
    countIssues: jest
      .fn()
      .mockResolvedValue(counts ?? { bounced: 0, complained: 0, accounts: 0 }),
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
    } as unknown as EmailHealthService;

    await expect(new EmailHealthController(service).getReport()).resolves.toBe(
      report,
    );
    expect(service.getReport).toHaveBeenCalled();
  });
});
