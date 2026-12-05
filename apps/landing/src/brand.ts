import brandConfig from "../../../brand.config.json";

/**
 * Canonical brand configuration, shared with the SPA and the API through
 * `brand.config.json` at the repository root. `astro.config.mjs` reads the
 * same file for `site`, so canonical URLs, the sitemap and the redirect
 * guard cannot drift from the deployment domain.
 */
export const BRAND = brandConfig;
export const BRAND_ORIGIN = new URL(brandConfig.origin);
