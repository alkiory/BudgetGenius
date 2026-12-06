import {
  CURRENCY_CACHE_KEY,
  CURRENCY_LAST_GOOD_KEY,
  CurrencyRates,
  CurrencyService,
} from '@infrastructure/currency/currency.service';

const LAST_GOOD: CurrencyRates = {
  base: 'USD',
  rates: { USD: 1, EUR: 0.91, COP: 3980 },
  fetchedAt: '2026-12-01T08:00:00.000Z',
  source: 'live',
};

function setup(getJson: (key: string) => Promise<unknown>) {
  const redis = {
    isConnected: jest.fn(() => true),
    getJson: jest.fn(getJson),
    set: jest.fn(async () => undefined),
  };
  const logger = {
    warn: jest.fn(),
    log: jest.fn(),
    error: jest.fn(),
  };
  const service = new CurrencyService(redis as never, logger as never);
  return { service, redis, logger };
}

describe('CurrencyService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('serves and persists a live quote', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        result: 'success',
        rates: { EUR: 0.9, COP: 4000 },
      }),
    } as never);
    const { service, redis } = setup(async () => null);

    const result = await service.getRates();

    expect(result.source).toBe('live');
    expect(result.rates).toEqual({ USD: 1, EUR: 0.9, COP: 4000 });
    expect(redis.set).toHaveBeenCalledWith(
      CURRENCY_CACHE_KEY,
      expect.objectContaining({ source: 'live' }),
      24 * 60 * 60,
    );
    expect(redis.set).toHaveBeenCalledWith(
      CURRENCY_LAST_GOOD_KEY,
      expect.objectContaining({ source: 'live' }),
      30 * 24 * 60 * 60,
    );
  });

  it('does not extend a cached quote past its 24-hour window', async () => {
    const fetchedAt = Date.parse(LAST_GOOD.fetchedAt);
    const now = jest.spyOn(Date, 'now');
    now.mockReturnValue(fetchedAt + 23 * 60 * 60 * 1000);
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockRejectedValue(new Error('provider offline'));
    const { service } = setup(async (key) =>
      key === CURRENCY_CACHE_KEY ? LAST_GOOD : null,
    );

    const cached = await service.getRates();
    expect(cached.source).toBe('live');

    // One hour later the quote is 24 hours old: the in-memory copy must have
    // expired and the service must try the provider again.
    now.mockReturnValue(fetchedAt + 25 * 60 * 60 * 1000);
    const afterExpiry = await service.getRates();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(afterExpiry.source).toBe('stale');
  });

  it('uses the last good quote when the provider fails and the daily cache expired', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockRejectedValue(new Error('provider offline'));
    const { service, logger } = setup(async (key) =>
      key === CURRENCY_LAST_GOOD_KEY ? LAST_GOOD : null,
    );

    const result = await service.getRates();

    expect(result).toMatchObject({
      source: 'stale',
      rates: LAST_GOOD.rates,
      fetchedAt: LAST_GOOD.fetchedAt,
    });
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('using last good quote'),
    );
  });

  it('marks the estimate clearly when there is no previous good quote', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockRejectedValue(new Error('provider offline'));
    const { service, logger } = setup(async () => null);

    const result = await service.getRates();

    expect(result.source).toBe('fallback');
    expect(result.rates).toEqual({ USD: 1, EUR: 0.92, COP: 4100 });
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('using fallback estimates'),
    );
  });
});
