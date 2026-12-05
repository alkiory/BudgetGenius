export interface BrowserLocation {
  origin: string;
  pathname: string;
  search: string;
  hash: string;
}

/**
 * Cross-host canonicalisation for the app.
 *
 * Firebase Hosting applies `redirects`/`rewrites` per site, not per hostname,
 * so the legacy `*.web.app` host cannot be 301'd from `firebase.json` while it
 * keeps serving the same site. Both hosts serve the same bundle; this guard
 * sends the legacy origin to the canonical one, preserving path, query and
 * hash, so old bookmarks, QR codes and invitation links keep working.
 *
 * Returns `null` when the current origin is already canonical (local dev, the
 * Capacitor WebView, or the production host itself).
 */
export const resolveCanonicalRedirect = (
  location: BrowserLocation,
  canonicalOrigin: string,
  legacyOrigins: readonly string[],
): string | null => {
  if (location.origin === canonicalOrigin) return null;
  if (!legacyOrigins.includes(location.origin)) return null;

  return `${canonicalOrigin}${location.pathname}${location.search}${location.hash}`;
};
