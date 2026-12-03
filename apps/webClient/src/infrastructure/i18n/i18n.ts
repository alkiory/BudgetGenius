import i18n from "i18next";
import { initReactI18next } from "react-i18next";

export const SUPPORTED_LOCALES = ["en-US", "es-CO"] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

type Lang = "en" | "es";

// Map locale codes to the translation key
const localeToLang: Record<string, Lang> = {
  "en-US": "en",
  "es-CO": "es",
};

/**
 * Each catalogue is ~25 KB gzipped and the app only ever renders one at a
 * time, so they are separate chunks: the detected language loads before the
 * first render and the other one only if the account switches to it.
 */
const catalogues: Record<Lang, () => Promise<{ default: object }>> = {
  en: () => import("./locales/en.json"),
  es: () => import("./locales/es.json"),
};

/**
 * Detect the best-matching supported locale from the browser's language.
 * e.g. navigator.language = 'es-ES' → 'es-CO' (Spanish), 'en-GB' → 'en-US' (English)
 */
export function detectBrowserLocale(): SupportedLocale {
  if (typeof navigator === "undefined") return "en-US";
  const browserLang = navigator.language;
  // If browser lang starts with 'es', match to Spanish; everything else defaults to English
  if (browserLang.startsWith("es")) return "es-CO";
  return "en-US";
}

/** The language a locale maps to, defaulting to English. */
export function languageForLocale(locale: string): Lang {
  return localeToLang[locale] ?? "en";
}

async function loadCatalogue(lang: Lang): Promise<object> {
  if (i18n.hasResourceBundle(lang, "translation")) {
    return i18n.getResourceBundle(lang, "translation");
  }
  const { default: messages } = await catalogues[lang]();
  i18n.addResourceBundle(lang, "translation", messages, true, true);
  return messages;
}

let initPromise: Promise<void> | null = null;

/**
 * Initialises i18n with the browser's language only. Must resolve before the
 * first render so the first paint is already translated.
 */
export function initI18n(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      const lang = languageForLocale(detectBrowserLocale());
      const messages = (await catalogues[lang]()).default;
      await i18n.use(initReactI18next).init({
        resources: { [lang]: { translation: messages } },
        lng: lang,
        fallbackLng: lang,
        interpolation: {
          escapeValue: false, // React already escapes values
        },
        returnNull: false,
        returnEmptyString: false,
      });
    })();
  }
  return initPromise;
}

/**
 * Switch the active language based on the user's locale setting.
 * e.g. "en-US" → "en", "es-CO" → "es". The target catalogue is fetched first,
 * so the UI never renders keys instead of labels.
 */
let switchSequence = 0;

export async function switchLanguage(locale: string): Promise<void> {
  const lang = languageForLocale(locale);
  const sequence = ++switchSequence;
  await loadCatalogue(lang);
  // Two callers can race (browser language first, saved settings next). Only
  // the most recent request may change the language once its chunk arrives.
  if (sequence !== switchSequence) return;
  if (i18n.language !== lang) {
    await i18n.changeLanguage(lang);
  }
}

export default i18n;
