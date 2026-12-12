import { changelog } from "@presentation/data/changelog";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, string>();
let storageBlocked = false;
const dispatchEvent = vi.fn();

const localStorageMock = {
  getItem: (key: string) => {
    if (storageBlocked) throw new Error("storage blocked");
    return store.get(key) ?? null;
  },
  setItem: (key: string, value: string) => {
    if (storageBlocked) throw new Error("storage blocked");
    store.set(key, value);
  },
};

beforeEach(() => {
  vi.resetModules();
  store.clear();
  storageBlocked = false;
  dispatchEvent.mockClear();
  vi.stubGlobal("window", {
    localStorage: localStorageMock,
    dispatchEvent,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function loadFeatureSeen() {
  return import("../featureSeen");
}

describe("feature seen state", () => {
  it("stores each feature under featureSeen:<key> and clears its badge", async () => {
    const {
      FEATURE_SEEN_STORAGE_PREFIX,
      hasUnseenFeature,
      markFeatureSeen,
    } = await loadFeatureSeen();

    expect(hasUnseenFeature("cards")).toBe(true);

    markFeatureSeen("cards");

    expect(store.get(`${FEATURE_SEEN_STORAGE_PREFIX}cards`)).toBe("1");
    expect(hasUnseenFeature("cards")).toBe(false);
    expect(dispatchEvent).toHaveBeenCalledTimes(1);
  });

  it("orders pending badges newest first and respects the cap", async () => {
    const {
      MAX_VISIBLE_FEATURE_BADGES,
      markFeatureSeen,
      visibleUnseenFeatures,
    } = await loadFeatureSeen();

    expect(visibleUnseenFeatures()).toEqual(["payments", "cards", "family"]);
    expect(visibleUnseenFeatures().length).toBeLessThanOrEqual(
      MAX_VISIBLE_FEATURE_BADGES,
    );

    markFeatureSeen("payments");
    expect(visibleUnseenFeatures()).toEqual(["cards", "family"]);
  });

  it("keeps the seen state after a reload", async () => {
    const firstLoad = await loadFeatureSeen();
    firstLoad.markFeatureSeen("family");

    vi.resetModules();
    const secondLoad = await loadFeatureSeen();

    expect(secondLoad.hasUnseenFeature("family")).toBe(false);
  });

  it("hides the badge in memory when storage is unavailable", async () => {
    storageBlocked = true;
    const { hasUnseenFeature, markFeatureSeen } = await loadFeatureSeen();

    expect(hasUnseenFeature("payments")).toBe(true);
    markFeatureSeen("payments");
    expect(hasUnseenFeature("payments")).toBe(false);
  });

  it("pins every badge key to a changelog release", async () => {
    const { FEATURE_RELEASES } = await loadFeatureSeen();

    for (const version of Object.values(FEATURE_RELEASES)) {
      expect(changelog.some((item) => item.version === version)).toBe(true);
    }
  });
});
