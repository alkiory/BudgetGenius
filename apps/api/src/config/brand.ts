/**
 * Canonical public web origin for the brand.
 *
 * Mirrors `brand.config.json` at the repository root — the API is compiled
 * with `apps/api` as its root, so it cannot import that file without changing
 * the `dist/` layout. `apps/api/test/brand-config.spec.ts` fails when these
 * values drift from the JSON, so the domain is still edited in one place.
 *
 * `PUBLIC_SITE_URL` overrides the origin for a deployment that serves the web
 * app from a different host without a rebuild; `FRONTEND_URL` remains the
 * operator-supplied CORS/session list and is merged on top of these defaults.
 */
const stripTrailingSlash = (value: string) => value.replace(/\/+$/, '');

export const DEFAULT_PUBLIC_SITE_URL =
  stripTrailingSlash(process.env.PUBLIC_SITE_URL?.trim() ?? '') ||
  'https://mykinyuu.alkiory.com';

/**
 * Hosts that still serve the same app during the transition. They stay in the
 * CORS allow-list so a browser that loaded the app from the old host before
 * the redirect shipped can still reach the API.
 */
export const LEGACY_PUBLIC_SITE_URLS = [
  'https://budgetgeniusia.web.app',
  'https://budgetgeniusia.firebaseapp.com',
] as const;
