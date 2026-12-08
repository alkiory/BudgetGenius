import { AiConsentRequiredError, AiService } from '@application/ai/ai.service';
import {
  AI_CONSENT_VERSION,
  UserSettingsService,
} from '@application/user/user-settings.service';

const buildService = (granted: boolean) => {
  const providerRepo = {
    find: jest.fn().mockResolvedValue([]),
    update: jest.fn().mockResolvedValue(undefined),
  };
  const logger = { warn: jest.fn(), error: jest.fn(), log: jest.fn() };
  const userService = {
    existsById: jest.fn().mockResolvedValue(true),
    getAiConsent: jest
      .fn()
      .mockResolvedValue({ granted, at: new Date('2026-12-06') }),
    setAiConsent: jest
      .fn()
      .mockResolvedValue({ aiConsent: !granted, aiConsentAt: new Date() }),
  };
  const redis = {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(undefined),
    delete: jest.fn().mockResolvedValue(1),
    keys: jest.fn().mockResolvedValue(['ai_answer:7:abc']),
  };
  const service = new AiService(
    logger as any,
    userService as any,
    redis as any,
    providerRepo as any,
  );
  return { service, userService, redis, providerRepo, logger };
};

describe('Finny — explicit consent', () => {
  it('refuses to send anything before the user allows it', async () => {
    const { service, providerRepo } = buildService(false);

    await expect(
      service.analyzeFinancialData(7, 'hola'),
    ).rejects.toBeInstanceOf(AiConsentRequiredError);
    // Not even the provider inventory is read for a prompt that cannot run.
    expect(providerRepo.find).not.toHaveBeenCalled();
  });

  it('reports the consent state next to availability', async () => {
    const { service } = buildService(false);

    const status = await service.getStatus(7);

    expect(status.consent).toBe(false);
    expect(status.consentAt).toBe('2026-12-06T00:00:00.000Z');
  });

  it('does not put the account holder name or undefined in the prompt', () => {
    const { service } = buildService(true);

    const prompt = (service as any).buildSystemPrompt({
      balance: 100,
      budgets: [{ name: 'Food' }],
    });

    expect(prompt).toContain('"balance":100');
    expect(prompt).not.toContain('undefined');
    expect(prompt).not.toContain('Test User');
  });

  it('deletes the thread and cached answers when consent is withdrawn', async () => {
    const { service, redis } = buildService(true);

    await service.setConsent(7, false);

    expect(redis.delete).toHaveBeenCalledWith('ai_history:7');
    expect(redis.delete).toHaveBeenCalledWith('ai_answer:7:abc');
  });

  it('keeps the thread when consent is granted', async () => {
    const { service, redis } = buildService(false);

    await service.setConsent(7, true);

    expect(redis.delete).not.toHaveBeenCalled();
  });
});

describe('UserSettingsService — AI consent record', () => {
  const settings = {
    id: 1,
    timezone: 'UTC',
    currency: 'EUR',
    locale: 'en-US',
    hasCompletedOnboarding: true,
    emailNotifications: true,
    budgetAlerts: true,
    transactionAlerts: false,
    marketingEmails: false,
    aiConsent: false,
    aiConsentAt: null,
    aiConsentVersion: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const setup = () => {
    const repo = {
      findByUserId: jest.fn().mockResolvedValue(settings),
      save: jest.fn(async (row) => row),
      create: jest.fn((row) => row),
    };
    return { service: new UserSettingsService(repo as any), repo };
  };

  it('stamps the date and text version on a grant', async () => {
    const { service } = setup();

    const result = await service.setAiConsent(7, true);

    expect(result.aiConsent).toBe(true);
    expect(result.aiConsentAt).toBeInstanceOf(Date);
    expect(result.aiConsentVersion).toBe(AI_CONSENT_VERSION);
  });

  it('keeps the change date but clears the accepted version on withdrawal', async () => {
    const { service } = setup();

    const result = await service.setAiConsent(7, false);

    expect(result.aiConsent).toBe(false);
    expect(result.aiConsentAt).toBeInstanceOf(Date);
    expect(result.aiConsentVersion).toBeNull();
  });
});
