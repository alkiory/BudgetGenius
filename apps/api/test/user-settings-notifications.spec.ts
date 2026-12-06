import { BadRequestException } from '@nestjs/common';
import { UserSettingsService } from '@application/user/user-settings.service';
import { UserSettingsRepository } from '@adapters/user/persistence/user-settings.repository';
import { UserSettings } from '@domain/user/user-settings.entity';

/**
 * 5.1 — the profile toggles were local-only until these preferences moved
 * onto `user_settings`. The mailer (5.2) reads them, so a PATCH that silently
 * drops a flag, or a legacy row that hydrates `undefined`, would flip a user's
 * choice without telling them. These tests pin the round trip and the
 * defaults on READ.
 */
const makeRepo = (initial?: UserSettings) => {
  let stored: UserSettings | undefined = initial ? { ...initial } : undefined;

  return {
    findByUserId: jest.fn(async () => stored),
    countFinancialHistory: jest.fn(async () => 0),
    create: jest.fn(
      (settings: Partial<UserSettings>) => ({ ...settings }) as UserSettings,
    ),
    save: jest.fn(async (settings: UserSettings) => {
      stored = settings;
      return settings;
    }),
    getStored: () => stored,
  };
};

const legacyRow: UserSettings = {
  id: 4,
  timezone: 'UTC',
  currency: 'EUR',
  locale: 'es-CO',
  hasCompletedOnboarding: true,
  // Pre-migration row: the columns did not exist when it was written, so
  // TypeORM hydrates them as `undefined` instead of the SQL DEFAULT.
  emailNotifications: undefined as unknown as boolean,
  budgetAlerts: undefined as unknown as boolean,
  transactionAlerts: undefined as unknown as boolean,
  marketingEmails: undefined as unknown as boolean,
  aiConsent: undefined as unknown as boolean,
  aiConsentAt: undefined as unknown as Date | null,
  aiConsentVersion: undefined as unknown as string | null,
  createdAt: new Date(),
  updatedAt: new Date(),
  user: { id: 1 } as UserSettings['user'],
};

const buildService = (repo: ReturnType<typeof makeRepo>) =>
  new UserSettingsService(repo as unknown as UserSettingsRepository);

describe('UserSettingsService — notification preferences', () => {
  it('reads the shipped defaults for a row created before the columns existed', async () => {
    const service = buildService(makeRepo(legacyRow));

    const settings = await service.getOrCreateSettings(1);

    expect(settings.emailNotifications).toBe(true);
    expect(settings.budgetAlerts).toBe(true);
    expect(settings.transactionAlerts).toBe(false);
    expect(settings.marketingEmails).toBe(false);
  });

  it('persists each toggle without touching the other settings', async () => {
    const repo = makeRepo(legacyRow);
    const service = buildService(repo);

    const saved = await service.updateSettings(1, {
      emailNotifications: false,
      marketingEmails: true,
    });

    expect(saved.emailNotifications).toBe(false);
    expect(saved.marketingEmails).toBe(true);
    // Untouched flags keep their stored value, not the DTO default.
    expect(saved.budgetAlerts).toBeUndefined();
    expect(saved.timezone).toBe('UTC');
    expect(saved.locale).toBe('es-CO');
    expect(repo.save).toHaveBeenCalledTimes(1);

    const readBack = await service.getOrCreateSettings(1);
    expect(readBack.emailNotifications).toBe(false);
    expect(readBack.marketingEmails).toBe(true);
    expect(readBack.budgetAlerts).toBe(true);
  });

  it('rejects a non-boolean toggle with a 400 and writes nothing', async () => {
    const repo = makeRepo(legacyRow);
    const service = buildService(repo);

    await expect(
      service.updateSettings(1, {
        marketingEmails: 'yes' as unknown as boolean,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(repo.save).not.toHaveBeenCalled();
    expect(repo.getStored()?.marketingEmails).toBeUndefined();
  });

  it('seeds the defaults on the first row so a later READ is complete', async () => {
    const repo = makeRepo(undefined);
    const service = buildService(repo);

    const settings = await service.getOrCreateSettings(1);

    expect(settings.emailNotifications).toBe(true);
    expect(settings.budgetAlerts).toBe(true);
    expect(settings.transactionAlerts).toBe(false);
    expect(settings.marketingEmails).toBe(false);
    // The seed is persisted, not only mapped into the response.
    expect(repo.getStored()?.emailNotifications).toBe(true);
  });
});
