import { useLocale } from "@adapters/hooks/useLocale";
import { useFetchTransactions } from "@adapters/query/dashboard";
import { RootState } from "@adapters/store/rootStore";
import Loader from "@presentation/components/loader";
import { AnimatedNumber } from "@presentation/components/ui/animated-number";
import { Button } from "@presentation/components/ui/button";
import { TransactionTypeBadge } from "@presentation/components/ui/transaction-type-badge";
import { Currency, currencyService } from "@presentation/utils/currencyService";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";

const PAGE_SIZE = 20;

/**
 * Every movement the family published, newest first.
 *
 * The group panel used to show the same three-row slice as the dashboard card,
 * which made a shared ledger of forty entries look like three. This list reads
 * `scope=group` with a growing limit, so the panel can actually be the place
 * where the family's movements live.
 */
export function SharedTransactions() {
  const { t } = useTranslation();
  const locale = useLocale();
  const user = useSelector((state: RootState) => state.auth.user);
  const settings = useSelector((state: RootState) => state.userSettings)
    ?.settings;
  const currency = (settings?.currency || "EUR") as Currency;

  const [limit, setLimit] = useState(PAGE_SIZE);
  const { data, isLoading, isFetching } = useFetchTransactions(
    0,
    limit,
    undefined,
    "group",
  );

  const rows = data?.transactions ?? [];
  const total = Number(data?.meta?.total ?? rows.length);
  const hasMore = rows.length < total;

  const money = (value: number) =>
    currencyService.formatCurrency(value, currency).formatted;

  return (
    <section className="glass-panel rounded-xl p-6">
      <h2 className="text-lg font-semibold">
        {t("groupDashboard.sharedTransactions")}
      </h2>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        {t("groupDashboard.sharedTransactionsHint")}
      </p>

      {isLoading && rows.length === 0 && <Loader />}

      {!isLoading && rows.length === 0 && (
        <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
          {t("groupDashboard.noSharedTransactions")}
        </p>
      )}

      <ul className="mt-4 space-y-2">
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

      {hasMore && (
        <div className="mt-4 flex justify-center">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setLimit((current) => current + PAGE_SIZE)}
            disabled={isFetching}
          >
            {t("groupDashboard.loadMore", {
              shown: rows.length,
              total,
            })}
          </Button>
        </div>
      )}
    </section>
  );
}
