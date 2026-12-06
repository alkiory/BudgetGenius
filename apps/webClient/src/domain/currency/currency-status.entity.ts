/** Where the rates behind converted family amounts came from. */
export type CurrencyRateSource = "live" | "stale" | "fallback";

export interface CurrencyStatus {
  /** False when every visible account uses the caller's currency. */
  conversionActive: boolean;
  /** Null when no conversion is happening. */
  source: CurrencyRateSource | null;
  /** When the last successful quote was fetched; null with no conversion. */
  fetchedAt: string | null;
}
