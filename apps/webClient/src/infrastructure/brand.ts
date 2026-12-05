import brandConfig from "../../../../brand.config.json";

export interface BrandConfig {
  name: string;
  origin: string;
  legacyOrigins: string[];
}

const stripTrailingSlash = (value: string) => value.replace(/\/+$/, "");

const configured = brandConfig as BrandConfig;

/**
 * Canonical brand configuration.
 *
 * `brand.config.json` at the repository root is the single source of truth:
 * the landing reads the same file, and the API mirrors these values (a spec
 * fails when the two drift). Changing the domain is a one-file edit.
 */
export const BRAND: BrandConfig = {
  name: configured.name,
  origin: stripTrailingSlash(configured.origin),
  legacyOrigins: configured.legacyOrigins.map(stripTrailingSlash),
};

/**
 * Public origin of the web app. `VITE_PUBLIC_SITE_URL` stays as the deployment
 * override — a preview channel or a temporary host — so an environment can
 * move without editing `brand.config.json`.
 */
export const PUBLIC_SITE_URL =
  stripTrailingSlash(
    (import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined)?.trim() ?? "",
  ) || BRAND.origin;
