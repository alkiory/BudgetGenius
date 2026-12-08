import { useCurrencyStatus } from "@adapters/query/currency";
import { useTranslation } from "react-i18next";

/**
 * Shown only while family amounts are actually being converted. A live quote
 * stays silent; a late quote and a made-up estimate are different warnings, so
 * nobody reads an old number as today's money.
 */
export function CurrencyRateNotice() {
  const { t, i18n } = useTranslation();
  const { data } = useCurrencyStatus();

  if (!data?.conversionActive || !data.source || data.source === "live") {
    return null;
  }

  const stale = data.source === "stale";
  const locale = i18n.language.startsWith("es") ? "es-ES" : "en-US";
  const parsed = data.fetchedAt ? new Date(data.fetchedAt) : null;
  const date =
    parsed && !Number.isNaN(parsed.getTime())
      ? new Intl.DateTimeFormat(locale, {
          day: "numeric",
          month: "long",
          year: "numeric",
        }).format(parsed)
      : t("currency.unknownDate");

  return (
    <div
      role="status"
      className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-100"
    >
      <p className="font-semibold">
        {t(stale ? "currency.staleTitle" : "currency.fallbackTitle")}
      </p>
      <p className="mt-1 leading-relaxed">
        {t(stale ? "currency.staleBody" : "currency.fallbackBody", { date })}{" "}
        {t("currency.source")}{" "}
        <a
          href="https://www.exchangerate-api.com/"
          target="_blank"
          rel="noreferrer"
          className="font-medium underline decoration-amber-600/40 underline-offset-2 hover:decoration-amber-600 dark:decoration-amber-300/40 dark:hover:decoration-amber-300"
        >
          ExchangeRate-API
        </a>
        .
      </p>
    </div>
  );
}
