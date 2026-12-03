import { useEffect, useState } from "react";

/** Same event the changelog page fires when it marks the newest release seen. */
const CHANGELOG_SEEN_EVENT = "changelog:seen";

/**
 * Whether the newest changelog release is newer than the one this browser
 * last saw. Re-evaluates when the changelog marks itself seen in this tab
 * (`changelog:seen`) and when another tab changes the stored version
 * (`storage`), so every changelog link stays in sync.
 *
 * The changelog data (~20 KB) is imported after the first paint instead of
 * being part of the entry: the dot can appear a tick later, but opening the
 * dashboard no longer downloads the whole release history.
 */
export function useChangelogUnseen(): boolean {
  const [hasUnseen, setHasUnseen] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const refresh = async () => {
      const { hasUnseenChangelogReleases } = await import(
        "@presentation/utils/changelogSeen"
      );
      if (!cancelled) setHasUnseen(hasUnseenChangelogReleases());
    };
    const onChange = () => void refresh();

    void refresh();
    window.addEventListener("storage", onChange);
    window.addEventListener(CHANGELOG_SEEN_EVENT, onChange);
    return () => {
      cancelled = true;
      window.removeEventListener("storage", onChange);
      window.removeEventListener(CHANGELOG_SEEN_EVENT, onChange);
    };
  }, []);

  return hasUnseen;
}
