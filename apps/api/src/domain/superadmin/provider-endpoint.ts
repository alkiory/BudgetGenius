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

/** An empty model falls back to the default instead of reaching the provider. */
export function normalizeModel(value?: string | null): string {
  return (value ?? '').trim() || DEFAULT_PROVIDER_MODEL;
}
