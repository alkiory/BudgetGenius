/**
 * Cookie consent, shared by the landing notice (`CookieConsent.astro`) and the
 * app notice (`CookieConsentNotice`). Both surfaces read and write the same
 * key: in production the landing and the app are served from the same origin,
 * so a choice made on one is honoured by the other.
 *
 * Bump COOKIE_CONSENT_VERSION when the set of cookies changes, so an answer
 * given for the old set no longer counts and the notice is shown again.
 */

export const COOKIE_CONSENT_KEY = "mykinyuu.cookieConsent";
export const COOKIE_CONSENT_VERSION = 1;

export type CookieConsentChoice = "all" | "essential";

export interface CookieConsentRecord {
  version: number;
  choice: CookieConsentChoice;
  at: string;
}

const isChoice = (value: unknown): value is CookieConsentChoice =>
  value === "all" || value === "essential";

/**
 * Reads a raw stored value. Anything malformed, from another version or with
 * an unknown choice counts as no answer, which shows the notice again.
 */
export function parseCookieConsent(
  raw: string | null | undefined,
): CookieConsentRecord | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<CookieConsentRecord> | null;
    if (
      !value ||
      value.version !== COOKIE_CONSENT_VERSION ||
      !isChoice(value.choice)
    ) {
      return null;
    }
    return {
      version: COOKIE_CONSENT_VERSION,
      choice: value.choice,
      at: typeof value.at === "string" ? value.at : "",
    };
  } catch {
    return null;
  }
}

/** The visitor's answer, or null when they have not decided yet. */
export function readCookieConsent(): CookieConsentRecord | null {
  if (typeof window === "undefined") return null;
  try {
    return parseCookieConsent(window.localStorage.getItem(COOKIE_CONSENT_KEY));
  } catch {
    // Storage can be blocked (private mode, cookies off): treat it as no answer.
    return null;
  }
}

/** Stores the answer. Returns it even when storage refuses the write. */
export function saveCookieConsent(
  choice: CookieConsentChoice,
  now: Date = new Date(),
): CookieConsentRecord {
  const record: CookieConsentRecord = {
    version: COOKIE_CONSENT_VERSION,
    choice,
    at: now.toISOString(),
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(COOKIE_CONSENT_KEY, JSON.stringify(record));
    } catch {
      // The choice still applies to this visit through the returned record.
    }
  }
  return record;
}

/** Forgets the answer, so the notice asks again. */
export function clearCookieConsent(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(COOKIE_CONSENT_KEY);
  } catch {
    // Nothing to clear.
  }
}

/** Analytics is opt-in: only an explicit "all" enables it. */
export function hasAnalyticsConsent(): boolean {
  return readCookieConsent()?.choice === "all";
}
