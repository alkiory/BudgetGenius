import { useCallback, useEffect, useSyncExternalStore } from "react";

/**
 * Features that can announce themselves with a “New” badge. The order is
 * newest release first, and every key is tied to the changelog entry that
 * introduced it.
 */
export const FEATURE_KEYS = ["payments", "cards", "family"] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];

/** Changelog release that introduced each feature, newest first. */
export const FEATURE_RELEASES: Record<FeatureKey, string> = {
  payments: "1.20",
  cards: "1.20",
  family: "1.20",
};

/** Never show more than three at once, even if more features are added. */
export const MAX_VISIBLE_FEATURE_BADGES = 3;

/**
 * MVP state is per device. Moving it to `user_settings` would make it follow
 * the account across devices, but that needs a server field and is out of
 * scope for this badge.
 */
export const FEATURE_SEEN_STORAGE_PREFIX = "featureSeen:";

/** Same-tab notification fired when a feature is marked as seen. */
export const FEATURE_SEEN_EVENT = "feature:seen";

/**
 * Storage can be unavailable (private mode, denied cookies). In that case the
 * badge still disappears for the rest of the session, but it may return after
 * a reload because there is nowhere durable to remember it.
 */
const seenInMemory = new Set<FeatureKey>();

const storageKey = (featureKey: FeatureKey): string =>
  `${FEATURE_SEEN_STORAGE_PREFIX}${featureKey}`;

function readStoredSeen(featureKey: FeatureKey): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(storageKey(featureKey)) === "1";
  } catch {
    return false;
  }
}

/** Raw unseen state, before applying the three-badge display cap. */
export function hasUnseenFeature(featureKey: FeatureKey): boolean {
  return !seenInMemory.has(featureKey) && !readStoredSeen(featureKey);
}

/** Unseen features in release order, capped for a calm navigation. */
export function visibleUnseenFeatures(): FeatureKey[] {
  return FEATURE_KEYS.filter(hasUnseenFeature).slice(
    0,
    MAX_VISIBLE_FEATURE_BADGES,
  );
}

/** Whether this feature currently gets a visible badge. */
export function hasVisibleUnseenFeature(featureKey: FeatureKey): boolean {
  return visibleUnseenFeatures().includes(featureKey);
}

/** Marks a feature as seen and notifies every badge in this tab. */
export function markFeatureSeen(featureKey: FeatureKey): void {
  const wasVisible = hasVisibleUnseenFeature(featureKey);
  seenInMemory.add(featureKey);

  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(featureKey), "1");
  } catch {
    // The in-memory set above still hides it for this session.
  }
  if (wasVisible) {
    window.dispatchEvent(new Event(FEATURE_SEEN_EVENT));
  }
}

function subscribeToFeatureSeen(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(FEATURE_SEEN_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(FEATURE_SEEN_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Reactive unseen state for a badge. */
export function useFeatureUnseen(featureKey: FeatureKey): boolean {
  const getSnapshot = useCallback(
    () => hasVisibleUnseenFeature(featureKey),
    [featureKey],
  );
  return useSyncExternalStore(subscribeToFeatureSeen, getSnapshot, () => false);
}

/** Call once from the feature page so its badge clears after the visit. */
export function useMarkFeatureSeen(featureKey: FeatureKey): void {
  useEffect(() => {
    markFeatureSeen(featureKey);
  }, [featureKey]);
}
