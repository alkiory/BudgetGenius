/**
 * The legal pages (privacy, terms) live in the app, not here: production
 * hosting rewrites `/privacy-policy` and `/terms-and-conditions` to the SPA
 * (see firebase.json and apps/webClient/nginx.conf). Locally the app runs on
 * its own Vite server, so a root-relative link from the landing lands on the
 * 404 page instead. In dev, point at the app origin; in a build, keep the
 * shared path so the hosting rewrite does its job.
 *
 * Override the dev origin with PUBLIC_APP_URL (e.g. a different port).
 */
const devAppUrl = import.meta.env.PUBLIC_APP_URL ?? "http://localhost:5173";

export const appHref = (path: string) =>
  import.meta.env.DEV ? `${devAppUrl}${path}` : path;
