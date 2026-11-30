/**
 * The configuration revision is what scopes a health write to the endpoint it
 * was measured against: without it, a failure from a previous endpoint could
 * be recorded on the current one (the row timestamp is not usable for an
 * equality match, since PostgreSQL keeps microseconds and a JS `Date` does
 * not). Here it only has to move when the endpoint or the key changes.
 */

import { AppProviderKeyService } from '@application/superadmin/app-provider-key.service';
import { sealSecret } from '@infrastructure/crypto/secret-box';

const storedRow = () => ({
  id: 1,
  label: 'Finny',
  provider: 'openai',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  configVersion: 3,
  encryptedKey: sealSecret('sk-test-12345678'),
  lastFour: '5678',
  isActive: true,
  priority: 0,
  lastUsedAt: null,
  lastFailedAt: new Date(),
  lastError: '401 Incorrect API key',
  createdAt: new Date(),
  updatedAt: new Date(),
});

const buildService = (stored: ReturnType<typeof storedRow>) => {
  const repo = {
    findOne: jest.fn().mockResolvedValue(stored),
    save: jest.fn(async (row: unknown) => row),
  };
  return new AppProviderKeyService(repo as any);
};

describe('AppProviderKeyService — configuration revision', () => {
  it('bumps the revision and clears the error when the endpoint changes', async () => {
    const stored = storedRow();
    const service = buildService(stored);

    await service.update(1, { baseUrl: 'https://openrouter.ai/api/v1' });

    expect(stored.configVersion).toBe(4);
    expect(stored.lastError).toBeNull();
    expect(stored.lastFailedAt).toBeNull();
  });

  it('keeps the revision for edits that do not change the provider call', async () => {
    const stored = storedRow();
    const service = buildService(stored);

    await service.update(1, { label: 'Renamed', priority: 2 });

    expect(stored.configVersion).toBe(3);
    expect(stored.lastError).toBe('401 Incorrect API key');
  });

  it('bumps the revision when the credential is replaced', async () => {
    const stored = storedRow();
    const service = buildService(stored);

    await service.update(1, { key: 'sk-new-87654321' });

    expect(stored.configVersion).toBe(4);
    expect(stored.lastFour).toBe('4321');
  });
});
