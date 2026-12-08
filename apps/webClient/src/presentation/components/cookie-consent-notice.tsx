import {
  readCookieConsent,
  saveCookieConsent,
  type CookieConsentChoice,
} from "@infrastructure/cookie-consent";
import { startAnalytics } from "@infrastructure/firebaseConfig";
import { Button } from "@presentation/components/ui/button";
import { pageViewPath } from "@presentation/utils/page-view-path";
import { landingHref } from "@presentation/utils/routes";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

/**
 * The app shows the same notice as the landing, on the same stored answer, so
 * nobody has to visit the marketing site to have a say. The three links point
 * at the landing, which is where the legal pages live.
 */
export function CookieConsentNotice() {
  const { t } = useTranslation();
  const [answered, setAnswered] = useState(() => readCookieConsent() !== null);

  // Analytics was started as a module side effect before; it now loads only
  // for visitors who already granted the full consent.
  useEffect(() => {
    if (readCookieConsent()?.choice === "all") {
      void startAnalytics(
        pageViewPath(window.location.pathname),
        document.title,
      );
    }
  }, []);

  if (answered) return null;

  const answer = (choice: CookieConsentChoice) => {
    saveCookieConsent(choice);
    if (choice === "all") {
      void startAnalytics(
        pageViewPath(window.location.pathname),
        document.title,
      );
    }
    setAnswered(true);
  };

  // Finny owns the bottom-right corner on a phone, so the notice sits above it:
  // --floating-stack-top is derived from the launcher's own offset. From md the
  // launcher moves out of the card's width, so the notice can use the edge.
  return (
    <aside
      role="dialog"
      aria-modal="false"
      aria-labelledby="cookie-consent-title"
      className="fixed inset-x-3 bottom-[calc(var(--floating-stack-top)+0.5rem)] z-50 mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900 md:bottom-6"
    >
      <h2 id="cookie-consent-title" className="text-base font-semibold">
        {t("contact.cookieConsentTitle")}
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
        {t("contact.cookieConsentBody")}
      </p>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <a
          className="whitespace-nowrap text-teal-700 underline underline-offset-4 dark:text-teal-300"
          href={landingHref("/privacy-policy")}
        >
          {t("contact.privacyPolicy")}
        </a>
        <a
          className="whitespace-nowrap text-teal-700 underline underline-offset-4 dark:text-teal-300"
          href={landingHref("/cookie-policy/")}
        >
          {t("contact.cookiePolicy")}
        </a>
        <a
          className="whitespace-nowrap text-teal-700 underline underline-offset-4 dark:text-teal-300"
          href={landingHref("/terms-and-conditions")}
        >
          {t("contact.termsOfService")}
        </a>
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          className="flex-1"
          variant="default"
          size="lg"
          onClick={() => answer("all")}
        >
          {t("contact.cookieConsentAccept")}
        </Button>
        <Button
          className="flex-1"
          variant="outline"
          size="lg"
          onClick={() => answer("essential")}
        >
          {t("contact.cookieConsentEssential")}
        </Button>
      </div>
    </aside>
  );
}
