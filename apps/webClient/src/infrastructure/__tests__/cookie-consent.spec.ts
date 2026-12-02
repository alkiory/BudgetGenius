import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  COOKIE_CONSENT_KEY,
  COOKIE_CONSENT_VERSION,
  clearCookieConsent,
  hasAnalyticsConsent,
  parseCookieConsent,
  readCookieConsent,
  saveCookieConsent,
} from "../cookie-consent";

function createStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
    raw: data,
  };
}

let storage: ReturnType<typeof createStorage>;

beforeEach(() => {
  storage = createStorage();
  vi.stubGlobal("window", { localStorage: storage });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("parseCookieConsent", () => {
  it("keeps a record written for the current version", () => {
    const raw = JSON.stringify({
      version: COOKIE_CONSENT_VERSION,
      choice: "all",
      at: "2026-12-02T10:00:00.000Z",
    });

    expect(parseCookieConsent(raw)).toEqual({
      version: COOKIE_CONSENT_VERSION,
      choice: "all",
      at: "2026-12-02T10:00:00.000Z",
    });
  });

  it("treats no answer, junk, old versions and unknown choices as no answer", () => {
    expect(parseCookieConsent(null)).toBeNull();
    expect(parseCookieConsent("")).toBeNull();
    expect(parseCookieConsent("not json")).toBeNull();
    expect(parseCookieConsent("null")).toBeNull();
    expect(
      parseCookieConsent(
        JSON.stringify({ version: COOKIE_CONSENT_VERSION - 1, choice: "all" }),
      ),
    ).toBeNull();
    expect(
      parseCookieConsent(
        JSON.stringify({ version: COOKIE_CONSENT_VERSION, choice: "some" }),
      ),
    ).toBeNull();
    expect(
      parseCookieConsent(JSON.stringify({ choice: "all" })),
    ).toBeNull();
  });
});

describe("read, save and clear", () => {
  it("starts with no answer", () => {
    expect(readCookieConsent()).toBeNull();
  });

  it("round-trips a choice through storage", () => {
    const saved = saveCookieConsent("essential", new Date("2026-12-02T10:00:00.000Z"));

    expect(saved).toEqual({
      version: COOKIE_CONSENT_VERSION,
      choice: "essential",
      at: "2026-12-02T10:00:00.000Z",
    });
    expect(readCookieConsent()).toEqual(saved);
    expect(storage.raw.get(COOKIE_CONSENT_KEY)).toBe(JSON.stringify(saved));
  });

  it("asks again after the answer is cleared", () => {
    saveCookieConsent("all");
    expect(readCookieConsent()).not.toBeNull();

    clearCookieConsent();

    expect(readCookieConsent()).toBeNull();
    expect(storage.raw.has(COOKIE_CONSENT_KEY)).toBe(false);
  });

  it("survives a storage that throws", () => {
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    vi.stubGlobal("window", { localStorage: blocked });

    expect(readCookieConsent()).toBeNull();
    expect(() => saveCookieConsent("all")).not.toThrow();
    expect(() => clearCookieConsent()).not.toThrow();
    expect(hasAnalyticsConsent()).toBe(false);
  });
});

describe("hasAnalyticsConsent", () => {
  it("is opt-in: only an explicit accept-all enables Analytics", () => {
    expect(hasAnalyticsConsent()).toBe(false);

    saveCookieConsent("essential");
    expect(hasAnalyticsConsent()).toBe(false);

    saveCookieConsent("all");
    expect(hasAnalyticsConsent()).toBe(true);
  });
});
