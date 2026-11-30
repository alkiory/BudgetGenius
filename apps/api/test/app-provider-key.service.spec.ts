/**
 * The configuration revision scopes a health write to the endpoint it was
 * measured against. It must move exactly when the endpoint or credential
 * changes, and the change has to write the health reset explicitly: `save`
 * only writes columns that differ from the row it read, so a failure recorded
 * between that read and the write would survive with both fields already null.
 */

import { AppProviderKeyService } from '@application/superadmin/app-provider-key.service';
import { sealSecret } from '@infrastructure/crypto/secret-box';

const storedRow = (overrides: Record<string, unknown> = {}) => ({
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
  lastFailedAt: null,
  lastError: null,
  lastAuthFailure: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

const buildService = (stored: ReturnType<typeof storedRow>) => {
  const repo = {
    find: jest.fn().mockResolvedValue([stored]),
    findOne: jest.fn().mockResolvedValue(stored),
    save: jest.fn(async (row: unknown) => row),
    update: jest.fn().mockResolvedValue(undefined),
  };
  return { service: new AppProviderKeyService(repo as any), repo };
};

describe('AppProviderKeyService — configuration revision', () => {
  it('bumps the revision and writes the health reset when the endpoint changes', async () => {
    const stored = storedRow({
      lastFailedAt: new Date(),
      lastError: '401 Incorrect API key',
    });
    const { service, repo } = buildService(stored);

    await service.update(1, { baseUrl: 'https://openrouter.ai/api/v1' });

    expect(stored.configVersion).toBe(4);
    expect(stored.lastError).toBeNull();
    expect(repo.save).not.toHaveBeenCalled();
    expect(repo.update).toHaveBeenCalledWith(
      1,
      expect.objectContaining({
        baseUrl: 'https://openrouter.ai/api/v1',
        configVersion: 4,
        lastFailedAt: null,
        lastError: null,
        // The classification belongs to the old endpoint's 401 as well.
        lastAuthFailure: null,
      }),
    );
  });

  it('still writes the reset when the failure arrived after the row was read', async () => {
    // Both health fields look clean in memory; the explicit update is what
    // clears a failure committed by a request already in flight.
    const stored = storedRow();
    const { service, repo } = buildService(stored);

    await service.update(1, { model: 'gpt-6.2-sol' });

    expect(repo.update).toHaveBeenCalledWith(
      1,
      expect.objectContaining({
        model: 'gpt-6.2-sol',
        configVersion: 4,
        lastFailedAt: null,
        lastError: null,
      }),
    );
  });

  it('keeps the revision for edits that do not change the provider call', async () => {
    const stored = storedRow({ lastError: '401 Incorrect API key' });
    const { service, repo } = buildService(stored);

    await service.update(1, { label: 'Renamed', priority: 2 });

    expect(stored.configVersion).toBe(3);
    expect(stored.lastError).toBe('401 Incorrect API key');
    expect(repo.update).not.toHaveBeenCalled();
    expect(repo.save).toHaveBeenCalled();
  });

  it('bumps the revision when the credential is replaced', async () => {
    const stored = storedRow();
    const { service, repo } = buildService(stored);

    await service.update(1, { key: 'sk-new-87654321' });

    expect(stored.configVersion).toBe(4);
    expect(stored.lastFour).toBe('4321');
    expect(repo.update).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ configVersion: 4, lastError: null }),
    );
  });

  it('accepts an explicit null to restore inheritance', async () => {
    const stored = storedRow();
    const { service, repo } = buildService(stored);

    // The API receives JSON null even though the DTO types the field as a
    // string; it must not blow up on `.trim()`.
    await expect(
      service.update(1, { baseUrl: null as unknown as string }),
    ).resolves.toBeDefined();

    expect(stored.baseUrl).toBeNull();
    expect(repo.update).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ baseUrl: null, configVersion: 4 }),
    );
  });

  it('unpins the endpoint when the field is cleared', async () => {
    const stored = storedRow();
    const { service, repo } = buildService(stored);

    await service.update(1, { baseUrl: '' });

    expect(stored.baseUrl).toBeNull();
    expect(repo.update).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ baseUrl: null, configVersion: 4 }),
    );
  });
});

/**
 * The backoffice shows the URL the next prompt would actually call, so a 404
 * can be traced to the endpoint without reading the container logs. A row
 * without its own value reports the deployment's, and nothing configured
 * means OpenAI — the same fallback the SDK applies.
 */
describe('AppProviderKeyService — effective endpoint', () => {
  const withDeploymentEndpoint = async (
    value: string | undefined,
    run: () => Promise<void>,
  ) => {
    const previous = process.env.OPENAI_BASE_URL;
    if (value === undefined) delete process.env.OPENAI_BASE_URL;
    else process.env.OPENAI_BASE_URL = value;
    try {
      await run();
    } finally {
      if (previous === undefined) delete process.env.OPENAI_BASE_URL;
      else process.env.OPENAI_BASE_URL = previous;
    }
  };

  it("reports the row's own endpoint", async () => {
    const { service } = buildService(
      storedRow({ baseUrl: 'https://openrouter.ai/api/v1' }),
    );

    const [row] = await service.findAll();

    expect(row.baseUrl).toBe('https://openrouter.ai/api/v1');
    expect(row.effectiveBaseUrl).toBe('https://openrouter.ai/api/v1');
  });

  it('reports the inherited deployment endpoint for a row without one', async () => {
    await withDeploymentEndpoint('https://gateway.internal/v1/', async () => {
      const { service } = buildService(storedRow({ baseUrl: null }));

      const [row] = await service.findAll();

      expect(row.baseUrl).toBeNull();
      expect(row.effectiveBaseUrl).toBe('https://gateway.internal/v1');
    });
  });

  it('reports OpenAI when neither the row nor the deployment sets one', async () => {
    await withDeploymentEndpoint(undefined, async () => {
      const { service } = buildService(storedRow({ baseUrl: null }));

      const [row] = await service.findAll();

      expect(row.effectiveBaseUrl).toBe('https://api.openai.com/v1');
    });
  });
});

/**
 * A row with its own endpoint belongs to a provider that names models its own
 * way, so OpenAI's default model must not travel there by accident.
 */
describe('AppProviderKeyService — endpoint and model pairing', () => {
  const buildCreateService = () => {
    const repo = {
      create: jest.fn((row: unknown) => row),
      save: jest.fn(async (row: unknown) => row),
    };
    return { service: new AppProviderKeyService(repo as any), repo };
  };

  it('leaves an inherited key on the deployment endpoint and model', async () => {
    const { service, repo } = buildCreateService();

    await service.create({ label: 'Inherited', key: 'sk-test-12345678' });

    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'custom',
        baseUrl: null,
        model: 'gpt-4o-mini',
      }),
    );
  });

  it('rejects a custom endpoint without a model on create', async () => {
    const { service, repo } = buildCreateService();

    await expect(
      service.create({
        label: 'OpenRouter',
        key: 'sk-or-v1-12345678',
        baseUrl: 'https://openrouter.ai/api/v1',
        model: '',
      }),
    ).rejects.toThrow(/model is required/i);
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('accepts a custom endpoint with its provider model', async () => {
    const { service, repo } = buildCreateService();

    await service.create({
      label: 'OpenRouter',
      key: 'sk-or-v1-12345678',
      baseUrl: 'https://openrouter.ai/api/v1',
      model: ' openai/gpt-4o-mini ',
    });

    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        baseUrl: 'https://openrouter.ai/api/v1',
        model: 'openai/gpt-4o-mini',
      }),
    );
  });

  it('rejects pointing an existing row at an endpoint without a model', async () => {
    const stored = storedRow({ model: '' });
    const { service } = buildService(stored);

    await expect(
      service.update(1, { baseUrl: 'https://openrouter.ai/api/v1' }),
    ).rejects.toThrow(/model is required/i);
    expect(stored.baseUrl).toBe('https://api.openai.com/v1');
  });
});
