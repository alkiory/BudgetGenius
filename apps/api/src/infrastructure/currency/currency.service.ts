import { Injectable } from '@nestjs/common';
import { RedisService } from '@infrastructure/config/redis.service';
import { LoggingService } from '@infrastructure/log/logger.service';
import { SupportedCurrency } from '@domain/user/user-settings.entity';

export type CurrencyRateSource = 'live' | 'stale' | 'fallback';

export interface CurrencyRates {
  base: 'USD';
  rates: Record<SupportedCurrency, number>;
  fetchedAt: string;
  source: CurrencyRateSource;
}

export const CURRENCY_CACHE_KEY = 'bg:exchange_rates:usd';
export const CURRENCY_LAST_GOOD_KEY = 'bg:exchange_rates:usd:last_good';

const CACHE_TTL_SECONDS = 24 * 60 * 60;
const LAST_GOOD_TTL_SECONDS = 30 * 24 * 60 * 60;
const UPSTREAM_URL = 'https://open.er-api.com/v6/latest/USD';

/**
 * Only used when the provider has never answered successfully and Redis has no
 * previous quote. It is an estimate, never presented as a live rate: the API
 * reports `source: 'fallback'` and the client warns before the user trusts a
 * converted amount.
 */
const FALLBACK_RATES: Record<SupportedCurrency, number> = {
  USD: 1,
  EUR: 0.92,
  COP: 4100,
};

const hasAllRates = (rates: Record<string, number> | undefined): boolean =>
  !!rates &&
  ['USD', 'EUR', 'COP'].every(
    (code) => Number.isFinite(Number(rates[code])) && Number(rates[code]) > 0,
  );

@Injectable()
export class CurrencyService {
  // Development runs without Redis (`isConnected()` is false), so a small
  // in-process copy keeps one dashboard request from hitting the provider
  // four times (overview, recent, budgets, ledger).
  private memoryCache: { rates: CurrencyRates; expiresAt: number } | null =
    null;

  // Kept separately from the TTL cache: when the daily quote expires and the
  // provider is down, the last successful quote is still the best answer.
  private lastGoodRates: CurrencyRates | null = null;

  constructor(
    private readonly redis: RedisService,
    private readonly logger: LoggingService,
  ) {}

  /**
   * USD-anchored rates. One upstream call per day: the Redis copy is shared by
   * every dashboard request, so a family with three currencies does not fan
   * out into three provider calls.
   */
  async getRates(): Promise<CurrencyRates> {
    if (this.memoryCache && Date.now() < this.memoryCache.expiresAt) {
      return this.memoryCache.rates;
    }

    const cached = await this.readCache();
    if (cached) {
      this.rememberGoodRates(cached);
      // Honour the age of the Redis quote: a copy that is already 23 hours old
      // must not live another 24 hours in memory and pass for a fresh rate.
      const age = Date.now() - Date.parse(cached.fetchedAt);
      const ttl = Math.max(
        0,
        Math.min(CACHE_TTL_SECONDS * 1000, CACHE_TTL_SECONDS * 1000 - age),
      );
      this.memoryCache = { rates: cached, expiresAt: Date.now() + ttl };
      return cached;
    }

    try {
      const response = await fetch(UPSTREAM_URL, {
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok) {
        throw new Error(`upstream HTTP ${response.status}`);
      }
      const body = (await response.json()) as {
        result?: string;
        rates?: Record<string, number>;
      };
      if (body.result !== 'success' || !body.rates) {
        throw new Error('upstream returned no rates');
      }

      const eur = Number(body.rates.EUR);
      const cop = Number(body.rates.COP);
      if (
        !Number.isFinite(eur) ||
        eur <= 0 ||
        !Number.isFinite(cop) ||
        cop <= 0
      ) {
        throw new Error('upstream rates incomplete');
      }
      const rates: Record<SupportedCurrency, number> = {
        USD: 1,
        EUR: eur,
        COP: cop,
      };
      const fresh: CurrencyRates = {
        base: 'USD',
        rates,
        fetchedAt: new Date().toISOString(),
        source: 'live',
      };
      await this.writeCache(fresh);
      this.rememberGoodRates(fresh);
      this.memoryCache = {
        rates: fresh,
        expiresAt: Date.now() + CACHE_TTL_SECONDS * 1000,
      };
      return fresh;
    } catch (error) {
      const message = (error as Error)?.message ?? String(error);
      const lastGood = await this.readLastGood();
      if (lastGood) {
        this.logger.warn(
          `currency:rates unavailable (${message}); using last good quote from ${lastGood.fetchedAt}`,
        );
        const stale: CurrencyRates = { ...lastGood, source: 'stale' };
        this.memoryCache = {
          rates: stale,
          expiresAt: Date.now() + 5 * 60 * 1000,
        };
        return stale;
      }

      this.logger.warn(
        `currency:rates unavailable (${message}); using fallback estimates`,
      );
      const fallback: CurrencyRates = {
        base: 'USD',
        rates: FALLBACK_RATES,
        fetchedAt: new Date().toISOString(),
        source: 'fallback',
      };
      // Retry sooner than a live quote: the provider may recover in minutes.
      this.memoryCache = {
        rates: fallback,
        expiresAt: Date.now() + 5 * 60 * 1000,
      };
      return fallback;
    }
  }

  /** Multiplier that turns one `from` unit into `to` units. */
  async rate(from: SupportedCurrency, to: SupportedCurrency): Promise<number> {
    if (from === to) return 1;
    const { rates } = await this.getRates();
    const source = rates[from];
    const target = rates[to];
    if (!source || !target) return 1;
    return target / source;
  }

  private rememberGoodRates(rates: CurrencyRates): void {
    this.lastGoodRates = rates;
  }

  private async readCache(): Promise<CurrencyRates | null> {
    if (!this.redis.isConnected()) return null;
    try {
      const raw = await this.redis.getJson<CurrencyRates>(CURRENCY_CACHE_KEY);
      if (!raw?.rates || !hasAllRates(raw.rates)) return null;
      const age = Date.now() - Date.parse(raw.fetchedAt);
      if (!Number.isFinite(age) || age >= CACHE_TTL_SECONDS * 1000) {
        return null;
      }
      return { ...raw, source: 'live' };
    } catch (error) {
      this.logger.warn(
        `currency:cache read failed (${(error as Error)?.message ?? error})`,
      );
      return null;
    }
  }

  /**
   * A quote that answered successfully at some point. It is stored without the
   * short TTL so a provider outage after 24 hours still has a real rate to fall
   * back to instead of the made-up fallback table.
   */
  private async readLastGood(): Promise<CurrencyRates | null> {
    if (this.lastGoodRates) {
      const age = Date.now() - Date.parse(this.lastGoodRates.fetchedAt);
      if (Number.isFinite(age) && age <= LAST_GOOD_TTL_SECONDS * 1000) {
        return this.lastGoodRates;
      }
      this.lastGoodRates = null;
    }
    if (!this.redis.isConnected()) return null;
    try {
      const raw = await this.redis.getJson<CurrencyRates>(
        CURRENCY_LAST_GOOD_KEY,
      );
      if (!raw?.rates || !raw.fetchedAt || !hasAllRates(raw.rates)) return null;
      const age = Date.now() - Date.parse(raw.fetchedAt);
      if (!Number.isFinite(age) || age > LAST_GOOD_TTL_SECONDS * 1000) {
        return null;
      }
      this.lastGoodRates = { ...raw, source: 'live' };
      return this.lastGoodRates;
    } catch (error) {
      this.logger.warn(
        `currency:last-good read failed (${
          (error as Error)?.message ?? error
        })`,
      );
      return null;
    }
  }

  private async writeCache(rates: CurrencyRates): Promise<void> {
    if (!this.redis.isConnected()) return;
    try {
      await this.redis.set(CURRENCY_CACHE_KEY, rates, CACHE_TTL_SECONDS);
      await this.redis.set(
        CURRENCY_LAST_GOOD_KEY,
        rates,
        LAST_GOOD_TTL_SECONDS,
      );
    } catch (error) {
      this.logger.warn(
        `currency:cache write failed (${(error as Error)?.message ?? error})`,
      );
    }
  }
}
