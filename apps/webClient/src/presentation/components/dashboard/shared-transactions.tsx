import { HttpTransactionRepository } from "@adapters/http/transaction.repository";
import { useLocale } from "@adapters/hooks/useLocale";
import { useUserSettings } from "@adapters/hooks/useUserSettings";
import { useFetchTransactions } from "@adapters/query/dashboard";
import { RootState } from "@adapters/store/rootStore";
import type {
  ExportFormat,
  ExportLocale,
} from "@domain/dashboard/reports/reports.repository";
import Loader from "@presentation/components/loader";
import { ExportMenu } from "@presentation/components/dashboard/export-menu";
import { AnimatedNumber } from "@presentation/components/ui/animated-number";
import { Button } from "@presentation/components/ui/button";
import { TransactionTypeBadge } from "@presentation/components/ui/transaction-type-badge";
import { useFileDownload } from "@presentation/hooks/useFileDownload";
import { currencyService, toCurrency } from "@presentation/utils/currencyService";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import toast from "react-hot-toast";

/** One page of a card this size; the whole list never loads at once. */
const PAGE_SIZE = 5;

/**
 * Every movement the family published, newest first, in pages.
 *
 * The group panel used to show the same three-row slice as the dashboard card,
 * which made a shared ledger of forty entries look like three. It now reads
 * `scope=group` one page at a time: the page the reader is on is the only slice
 * the API returns, so a long family history costs the same as a short one.
 */
export function SharedTransactions() {
  const { t, i18n } = useTranslation();
  const locale = useLocale();
  const user = useSelector((state: RootState) => state.auth.user);
  const downloadFile = useFileDownload();

  const settings = useUserSettings();
  const currency = toCurrency(settings?.currency);

  const [page, setPage] = useState(1);
  const [isExporting, setIsExporting] = useState<ExportFormat | null>(null);
  const { data, isLoading, isFetching } = useFetchTransactions(
    (page - 1) * PAGE_SIZE,
    PAGE_SIZE,
    undefined,
    "group",
  );

  const rows = data?.transactions ?? [];
  const total = Number(data?.meta?.total ?? 0);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // A deleted row can shrink the list under the reader's feet; walk back to the
  // last real page instead of leaving them on an empty one.
  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const showLoader = rows.length === 0 && (isLoading || page > pageCount);
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);

  const money = (value: number) =>
    currencyService.formatCurrency(value, currency).formatted;

  /**
   * The file holds the whole shared ledger, not the page on screen, and comes
   * from the same export pipeline as the transactions page (PDF / Excel, the
   * reader's currency, the owner column that the personal file leaves empty).
   */
  const handleExport = async (format: ExportFormat) => {
    if (isExporting || total === 0) return;
    setIsExporting(format);
    try {
      const blob = await HttpTransactionRepository.exportTransactions({
        format,
        locale: i18n.language as ExportLocale | undefined,
        filters: { categories: [] },
        scope: "group",
      });
      const extension = format === "pdf" ? "pdf" : "xlsx";
      await downloadFile(
        blob,
        `family-transactions-${new Date().toISOString().slice(0, 10)}.${extension}`,
      );
    } catch (error) {
      console.error("Family transactions export failed:", error);
      toast.error(t("common.exportError"));
    } finally {
      setIsExporting(null);
    }
  };

  return (
    <section className="glass-panel rounded-xl p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">
            {t("groupDashboard.sharedTransactions")}
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t("groupDashboard.sharedTransactionsHint")}
          </p>
        </div>
        <ExportMenu
          isExporting={isExporting}
          onExport={handleExport}
          disabled={total === 0}
        />
      </div>

      {showLoader && <Loader />}

      {!showLoader && rows.length === 0 && (
        <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
          {t("groupDashboard.noSharedTransactions")}
        </p>
      )}

      <ul
        className={`mt-4 space-y-2 transition-opacity ${
          isFetching ? "opacity-60" : "opacity-100"
        }`}
      >
        {rows.map((transaction) => {
          const isForeign = transaction.owner?.userId !== user?.id;
          return (
            <li
              key={transaction.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/60 bg-white/40 p-3 dark:border-white/[0.06] dark:bg-white/[0.02]"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <TransactionTypeBadge amount={transaction.amount} />
                  <p className="truncate font-medium">
                    {transaction.description}
                  </p>
                </div>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {isForeign && transaction.owner?.name
                    ? `${transaction.owner.name} · `
                    : ""}
                  {transaction.category} ·{" "}
                  {new Date(transaction.date).toLocaleDateString(locale, {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                </p>
              </div>
              <span
                className={`shrink-0 font-medium tabular-nums ${
                  transaction.amount >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                }`}
              >
                <AnimatedNumber
                  value={transaction.amount}
                  format={money}
                  duration={700}
                />
              </span>
            </li>
          );
        })}
      </ul>

      {total > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/60 pt-3 dark:border-white/[0.06]">
          <p
            className="text-xs text-slate-500 dark:text-slate-400"
            aria-live="polite"
          >
            {t("groupDashboard.showingRange", { from, to, total })}
          </p>

          {pageCount > 1 && (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                disabled={page <= 1 || isFetching}
              >
                {t("common.previous")}
              </Button>
              <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {t("common.page")} {page} {t("common.of")} {pageCount}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setPage((current) => Math.min(pageCount, current + 1))
                }
                disabled={page >= pageCount || isFetching}
              >
                {t("common.next")}
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
