// Namespace import: this project compiles without `esModuleInterop`, so the
// default-import form resolves to `undefined` at runtime under ts-jest.
import * as brandConfig from '../../../brand.config.json';
import {
  DEFAULT_PUBLIC_SITE_URL,
  LEGACY_PUBLIC_SITE_URLS,
} from '../src/config/brand';
import { PRODUCTION_DEFAULT_ORIGINS } from '../src/cors';

/**
 * `brand.config.json` is the single source of truth for the public origin.
 * The API cannot import it at build time (it would move `dist/`), so this spec
 * is what keeps its copy honest: changing the domain is a one-file edit and a
 * forgotten mirror fails here instead of shipping a mismatched CORS list.
 */
describe('brand config', () => {
  it('mirrors the canonical origin and the legacy hosts', () => {
    const expectedOrigin =
      process.env.PUBLIC_SITE_URL?.trim().replace(/\/+$/, '') ||
      brandConfig.origin;

    expect(DEFAULT_PUBLIC_SITE_URL).toBe(expectedOrigin);
    expect([...LEGACY_PUBLIC_SITE_URLS]).toEqual(brandConfig.legacyOrigins);
  });

  it('keeps the canonical origin and every legacy host allowed in production', () => {
    expect(PRODUCTION_DEFAULT_ORIGINS).toEqual(
      expect.arrayContaining([
        brandConfig.origin,
        ...brandConfig.legacyOrigins,
      ]),
    );
  });
});
