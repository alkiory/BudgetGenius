import en from "../../webClient/src/infrastructure/i18n/locales/en.json";
import es from "../../webClient/src/infrastructure/i18n/locales/es.json";

export type Lang = "en" | "es";

const locales = { en, es } as const;

/**
 * Landing copy comes from the SPA catalogue (`landing.*`) so the marketing
 * site and the app never drift. When the i18n catalogue is extracted into a
 * shared workspace package this import becomes a package specifier.
 */
export const getCopy = (lang: Lang) => locales[lang].landing;

/**
 * Legal copy (privacy, terms, cookies) lives in the same SPA catalogue, so the
 * static page and the in-app cookie notice read the exact same text instead of
 * drifting apart.
 */
export const getLegalCopy = (lang: Lang) => locales[lang].contact;

/** Small strings that only exist on the static landing. */
export const ui = {
  en: {
    nav: "Primary navigation",
    theme: "Theme",
    themeToLight: "Switch to light theme",
    themeToDark: "Switch to dark theme",
    light: "Light",
    dark: "Dark",
    menu: "Open menu",
    close: "Close menu",
    language: "Language",
    footerNav: "Footer",
    privacy: "Privacy",
    terms: "Terms",
    cookies: "Cookies",
    support: "Support",
    skip: "Skip to content",
    finnyAlt: "Finny, the My Kinyuu AI financial sidekick",
    screenshots: "My Kinyuu dashboard and mobile app screenshots",
    desktop: "Desktop",
    mobile: "Mobile",
  },
  es: {
    nav: "Navegación principal",
    theme: "Tema",
    themeToLight: "Cambiar al tema claro",
    themeToDark: "Cambiar al tema oscuro",
    light: "Claro",
    dark: "Oscuro",
    menu: "Abrir menú",
    close: "Cerrar menú",
    language: "Idioma",
    footerNav: "Pie de página",
    privacy: "Privacidad",
    terms: "Términos",
    cookies: "Cookies",
    support: "Soporte",
    skip: "Ir al contenido",
    finnyAlt: "Finny, el asistente financiero con IA de My Kinyuu",
    screenshots: "Capturas del panel y de la app móvil de My Kinyuu",
    desktop: "Escritorio",
    mobile: "Móvil",
  },
} as const;

/**
 * Same-origin in production (the SPA is mounted at /app/). In local dev the
 * landing runs on :4321 and the SPA on :5173, so point the CTAs there unless
 * PUBLIC_APP_URL says otherwise.
 */
const appBase =
  import.meta.env.PUBLIC_APP_URL ??
  (import.meta.env.DEV ? "http://localhost:5173" : "");

export const appHref = (path: string) => `${appBase}${path}`;

/**
 * Language counterparts for a landing path. `pathname` is the current
 * Astro pathname; unknown paths (e.g. /404) fall back to the home page so
 * the language switch never sends a visitor to a missing translation.
 */
export function alternateLangHref(pathname: string): {
  en: string;
  es: string;
} {
  const bare =
    pathname.replace(/^\/es(?=\/|$)/, "").replace(/\/+$/, "") || "/";
  const base = bare === "/" || bare === "/changelog" ? bare : "/";
  return {
    en: base,
    es: base === "/" ? "/es/" : `/es${base}/`,
  };
}

const githubRepo = "https://github.com/alkiory/BudgetGenius";

/** Stable asset published by every release since the automated pipeline. */
const stableApkHref = `${githubRepo}/releases/latest/download/BudgetGenius.apk`;

/** Always exists, even before the first release with the stable alias. */
const latestReleaseHref = `${githubRepo}/releases/latest`;

const apkOverride = (import.meta.env.PUBLIC_APK_URL ?? "").trim();

/**
 * Direct download of the newest stable APK. The release workflow publishes the
 * build twice — `BudgetGenius-vX.Y.Z.apk` and the stable `BudgetGenius.apk`
 * alias — so this URL keeps serving the latest release with no env change and
 * no redeploy. Set PUBLIC_APK_URL only to pin a specific build.
 */
export const apkHref = apkOverride || stableApkHref;

let resolvedApkHref: Promise<string> | undefined;

/**
 * True when `url` serves bytes. A range GET (not HEAD) is used because GitHub's
 * asset CDN does not always answer HEAD reliably, and it keeps the probe to a
 * single byte. Any network/HTTP problem counts as "missing".
 */
async function servesBytes(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, {
      headers: { Range: "bytes=0-0" },
      redirect: "follow",
      signal: AbortSignal.timeout(5000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Resolves the download destination once, at build time. The stable alias only
 * exists from the first release published with it, so a landing deployed before
 * that release falls back to the newest release page instead of shipping a 404.
 * Cached so a dev server or a many-page build probes GitHub at most once.
 */
export function resolveApkHref(): Promise<string> {
  resolvedApkHref ??= apkOverride
    ? Promise.resolve(apkOverride)
    : servesBytes(stableApkHref).then((available) =>
        available ? stableApkHref : latestReleaseHref,
      );
  return resolvedApkHref;
}
