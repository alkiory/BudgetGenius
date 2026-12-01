/**
 * Finny's answer cache.
 *
 * Asking the same question twice against unchanged figures must not pay the
 * provider twice: the second prompt returns the stored answer. Anything that
 * could change the answer — a different question, different figures, a failed
 * provider call — has to miss the cache.
 */

import { AiService } from '@application/ai/ai.service';
import { sealSecret } from '@infrastructure/crypto/secret-box';
import { UnauthorizedException } from '@nestjs/common';

const keyRow = (secret: string) => ({
  id: 1,
  label: 'primary',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  configVersion: 0,
  lastFour: secret.slice(-4),
  encryptedKey: sealSecret(secret),
  isActive: true,
  priority: 1,
  createdAt: new Date(),
  updatedAt: new Date(),
  lastFailedAt: null,
  lastError: null,
  lastAuthFailure: null,
});

const CONTEXT = { balance: -305, topCategory: 'Ocio', budgets: [] };

const buildService = () => {
  const store = new Map<string, string>();
  const repo = {
    find: jest.fn().mockResolvedValue([keyRow('sk-primary-1111')]),
    update: jest.fn().mockResolvedValue(undefined),
  };
  const logger = { warn: jest.fn(), error: jest.fn(), log: jest.fn() };
  const userService = {
    getById: jest.fn().mockResolvedValue({ name: 'Test', overviews: {} }),
    existsById: jest.fn().mockResolvedValue(true),
  };
  const redis = {
    get: jest.fn(async (key: string) => store.get(key) ?? null),
    set: jest.fn(async (key: string, value: string) => {
      store.set(key, String(value));
    }),
    delete: jest.fn(async (key: string) => (store.delete(key) ? 1 : 0)),
  };
  const service = new AiService(
    logger as any,
    userService as any,
    redis as any,
    repo as any,
  );
  return { service, redis, store, userService };
};

const answersStored = (redis: { set: jest.Mock }) =>
  redis.set.mock.calls.filter(([key]) => String(key).startsWith('ai_answer:'));

describe('AiService — answer cache', () => {
  it('answers the same question from the cache without calling the provider', async () => {
    const { service, redis } = buildService();
    const call = jest
      .spyOn(service as any, 'callOpenAI')
      .mockResolvedValue('Tu balance es -305,00 €.');

    const first = await service.analyzeFinancialData(
      7,
      '¿Cómo va mi balance?',
      CONTEXT,
    );
    const second = await service.analyzeFinancialData(
      7,
      '¿Cómo va mi balance?',
      CONTEXT,
    );

    expect(first).toBe('Tu balance es -305,00 €.');
    expect(second).toBe(first);
    expect(call).toHaveBeenCalledTimes(1);
    expect(answersStored(redis)).toHaveLength(1);
    // The TTL matches the thread, so a stale answer is not served for long.
    expect(answersStored(redis)[0][2]).toBe(30 * 60);
  });

  it('does not repeat the exchange in the thread when the cache answers', async () => {
    const { service, store } = buildService();
    jest.spyOn(service as any, 'callOpenAI').mockResolvedValue('Respuesta.');

    await service.analyzeFinancialData(7, 'hola', CONTEXT);
    await service.analyzeFinancialData(7, 'hola', CONTEXT);

    const history = JSON.parse(store.get('ai_history:7') ?? '[]');
    expect(history).toHaveLength(2);
  });

  it('treats casing and spacing as the same question', async () => {
    const { service } = buildService();
    const call = jest
      .spyOn(service as any, 'callOpenAI')
      .mockResolvedValue('Respuesta.');

    await service.analyzeFinancialData(7, '¿Cuánto  ahorro?', CONTEXT);
    await service.analyzeFinancialData(7, '  ¿cuánto ahorro?  ', CONTEXT);

    expect(call).toHaveBeenCalledTimes(1);
  });

  it('ignores the key order of the context object', async () => {
    const { service } = buildService();
    const call = jest
      .spyOn(service as any, 'callOpenAI')
      .mockResolvedValue('Respuesta.');

    await service.analyzeFinancialData(7, 'hola', {
      balance: -305,
      topCategory: 'Ocio',
    });
    await service.analyzeFinancialData(7, 'hola', {
      topCategory: 'Ocio',
      balance: -305,
    });

    expect(call).toHaveBeenCalledTimes(1);
  });

  it('misses the cache when the figures changed', async () => {
    const { service } = buildService();
    const call = jest
      .spyOn(service as any, 'callOpenAI')
      .mockResolvedValue('Respuesta.');

    await service.analyzeFinancialData(7, 'hola', { balance: -305 });
    await service.analyzeFinancialData(7, 'hola', { balance: -120 });

    expect(call).toHaveBeenCalledTimes(2);
  });

  it('keeps the cache per user', async () => {
    const { service } = buildService();
    const call = jest
      .spyOn(service as any, 'callOpenAI')
      .mockResolvedValue('Respuesta.');

    await service.analyzeFinancialData(7, 'hola', CONTEXT);
    await service.analyzeFinancialData(8, 'hola', CONTEXT);

    expect(call).toHaveBeenCalledTimes(2);
  });

  it('does not reuse an answer once another topic came after it', async () => {
    const { service, store } = buildService();
    // The rail sends the question alone; the provider reads the thread to
    // resolve "there". Replaying the grocery reply for a follow-up asked after
    // the transport topic would answer about the wrong category.
    const call = jest
      .spyOn(service as any, 'callOpenAI')
      .mockResolvedValueOnce('En alimentación gastaste 120 €.')
      .mockResolvedValueOnce('En transporte gastaste 40 €.')
      .mockResolvedValueOnce('En alimentación gastaste 120 €.');

    await service.analyzeFinancialData(7, '¿Cuánto gasté en alimentación?', CONTEXT);
    await service.analyzeFinancialData(7, '¿Cuánto gasté en transporte?', CONTEXT);
    const third = await service.analyzeFinancialData(
      7,
      '¿Cuánto gasté en alimentación?',
      CONTEXT,
    );

    expect(third).toBe('En alimentación gastaste 120 €.');
    expect(call).toHaveBeenCalledTimes(3);
    // The provider saw the whole thread, with the replayed answer recorded as a
    // real turn instead of being skipped.
    expect(JSON.parse(store.get('ai_history:7') ?? '[]')).toHaveLength(6);
  });

  it('replays a question only while it is the latest turn', async () => {
    const { service } = buildService();
    const call = jest
      .spyOn(service as any, 'callOpenAI')
      .mockResolvedValue('Respuesta.');

    await service.analyzeFinancialData(7, 'hola', CONTEXT);
    await service.analyzeFinancialData(7, 'hola', CONTEXT);
    await service.analyzeFinancialData(7, 'otra cosa', CONTEXT);
    await service.analyzeFinancialData(7, 'hola', CONTEXT);

    expect(call).toHaveBeenCalledTimes(3);
  });

  it('does not replay an answer the same question got for other figures', async () => {
    const { service } = buildService();
    // A -> B -> A with the same words: the A reply is cached and the question
    // matches, but the thread's latest answer is the B one, so replaying A would
    // leave the transcript and the rail telling different things.
    const call = jest
      .spyOn(service as any, 'callOpenAI')
      .mockResolvedValueOnce('Con 300 € de saldo.')
      .mockResolvedValueOnce('Con 120 € de saldo.')
      .mockResolvedValueOnce('Con 300 € de saldo, otra vez.');

    await service.analyzeFinancialData(7, '¿Cómo va mi balance?', { balance: -300 });
    await service.analyzeFinancialData(7, '¿Cómo va mi balance?', { balance: -120 });
    const third = await service.analyzeFinancialData(7, '¿Cómo va mi balance?', {
      balance: -300,
    });

    expect(third).toBe('Con 300 € de saldo, otra vez.');
    expect(call).toHaveBeenCalledTimes(3);
  });

  it('refuses a deleted account before the cache can answer', async () => {
    const { service, userService } = buildService();
    jest.spyOn(service as any, 'callOpenAI').mockResolvedValue('Respuesta.');

    // The reply is in the cache, then the account is deleted while its token is
    // still valid.
    await service.analyzeFinancialData(7, 'hola', CONTEXT);
    userService.getById.mockResolvedValue(null);
    userService.existsById.mockResolvedValue(false);

    await expect(
      service.analyzeFinancialData(7, 'hola', CONTEXT),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('does not refuse the session when the account could not be read', async () => {
    const { service, userService } = buildService();
    // `getById` answers null for a query it could not run; the client logs out on
    // a 401, so an unreadable database must surface as a retryable failure.
    userService.getById.mockResolvedValue(null);
    userService.existsById.mockRejectedValue(new Error('ETIMEDOUT'));

    const error = await service
      .analyzeFinancialData(7, 'hola', CONTEXT)
      .catch((thrown: Error) => thrown);

    expect(error).not.toBeInstanceOf(UnauthorizedException);
    expect((error as Error).message).toBe('ETIMEDOUT');
  });

  it('does not cache the provider-failure message', async () => {
    const { service, redis } = buildService();
    const call = jest
      .spyOn(service as any, 'callOpenAI')
      .mockRejectedValue({ status: 500, message: 'boom' });

    const first = await service.analyzeFinancialData(7, 'hola', CONTEXT);
    const second = await service.analyzeFinancialData(7, 'hola', CONTEXT);

    expect(first).toContain('trouble connecting');
    expect(second).toBe(first);
    expect(call).toHaveBeenCalledTimes(2);
    expect(answersStored(redis)).toHaveLength(0);
  });

  it('still answers when the cache keys fail in Redis', async () => {
    const { service, redis } = buildService();
    // Only the answer cache is unavailable: the thread keeps working, so the
    // prompt must still reach the provider instead of failing with it.
    redis.get.mockImplementation(async (key: string) => {
      if (key.startsWith('ai_answer:')) throw new Error('ECONNREFUSED');
      return null;
    });
    redis.set.mockImplementation(async (key: string) => {
      if (key.startsWith('ai_answer:')) throw new Error('ECONNREFUSED');
    });
    const call = jest
      .spyOn(service as any, 'callOpenAI')
      .mockResolvedValue('Respuesta.');

    await expect(
      service.analyzeFinancialData(7, 'hola', CONTEXT),
    ).resolves.toBe('Respuesta.');
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('still answers when the thread cannot be read or written', async () => {
    // Service-level scope: this suite drives `analyzeFinancialData` directly, so
    // it proves Finny recovers once a request reaches it. The Redis-backed rate
    // limiter that runs in front of the route is not exercised here.
    const { service, redis } = buildService();
    redis.get.mockRejectedValue(new Error('ECONNREFUSED'));
    redis.set.mockRejectedValue(new Error('ECONNREFUSED'));
    const call = jest
      .spyOn(service as any, 'callOpenAI')
      .mockResolvedValue('Respuesta.');

    await expect(
      service.analyzeFinancialData(7, 'hola', CONTEXT),
    ).resolves.toBe('Respuesta.');
    // The failed write must not be reported as a provider fault either.
    expect(call).toHaveBeenCalledTimes(1);
  });
});
