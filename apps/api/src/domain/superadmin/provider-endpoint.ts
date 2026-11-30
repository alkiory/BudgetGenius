/**
 * Where Finny sends a credential and which model it asks for.
 *
 * Any OpenAI-compatible API works: the SDK only needs a base URL, a bearer
 * key and the model identifier that provider expects. The values below are
 * the defaults a row gets when the backoffice leaves them empty, so existing
 * OpenAI keys keep working untouched.
 */

export const DEFAULT_PROVIDER_BASE_URL = 'https://api.openai.com/v1';
export const DEFAULT_PROVIDER_MODEL = 'gpt-4o-mini';

/** Trims whitespace and trailing slashes so `…/v1/` and `…/v1` match. */
export function normalizeBaseUrl(value?: string | null): string {
  const trimmed = (value ?? '').trim().replace(/\/+$/, '');
  return trimmed || DEFAULT_PROVIDER_BASE_URL;
}

/**
 * The endpoint a key is actually called at. A row without its own value
 * inherits the deployment's, and a deployment without one reaches OpenAI:
 * this is the URL the backoffice shows and the one an error message names.
 */
export function resolveBaseUrl(
  stored?: string | null,
  inherited: string | null | undefined = process.env.OPENAI_BASE_URL,
): string {
  return normalizeBaseUrl(stored || inherited);
}

/** An empty model falls back to the default instead of reaching the provider. */
export function normalizeModel(value?: string | null): string {
  return (value ?? '').trim() || DEFAULT_PROVIDER_MODEL;
}

/** Why a base URL cannot be used, or null when it is fine. */
export type ProviderBaseUrlProblem = 'scheme' | 'query' | 'insecure';

/**
 * Checks a base URL before it reaches the SDK.
 *
 * A query or fragment is rejected because the SDK appends the resource path
 * to the string (`https://host/v1?x=1` becomes `…/v1?x=1/chat/completions`),
 * which is not the request anyone meant. Plain http is only accepted for
 * local and private hosts: anywhere else it would put the provider key and
 * the user's financial context on the wire unencrypted.
 */
export function providerBaseUrlProblem(
  value: string,
): ProviderBaseUrlProblem | null {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return 'scheme';
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'scheme';
  // A bare `?` or `#` parses to an empty search/hash but still makes the SDK
  // append `/chat/completions` behind the delimiter.
  if (url.search || url.hash || /[?#]/.test(value)) return 'query';
  if (url.protocol === 'http:' && !isPrivateHostname(url.hostname)) {
    return 'insecure';
  }
  return null;
}

/** Loopback, RFC 1918, link-local and single-label (Compose/k8s) names. */
function isPrivateHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host === '::1') return true;
  if (host.includes(':')) {
    // Unique-local `fc00::/7` and link-local `fe80::/10` are as private as
    // RFC 1918; every other IPv6 literal is treated as public.
    const first = parseInt(host.split(':')[0], 16);
    return (
      !Number.isNaN(first) &&
      ((first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80)
    );
  }
  if (host.endsWith('.local') || host.endsWith('.internal')) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    return /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(
      host,
    );
  }
  return !host.includes('.');
}
