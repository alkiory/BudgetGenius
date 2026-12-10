import { useFetchCategoryContributions } from "@adapters/query/dashboard";
import { RootState } from "@adapters/store/rootStore";
import { EditTransaction } from "@presentation/components/dashboard/transaction/edit-transaction";
import { ChevronRight } from "@presentation/components/ui/animated-icons";
import { Currency, currencyService } from "@presentation/utils/currencyService";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";

/**
 * The caller's own rows for one budget category, newest first.
 *
 * A contribution is a ledger row, so correcting it here edits that row: the
 * account moves by the difference and the budget reads the new amount. The
 * list stays collapsed until asked because a budget opens with every category
 * at once, and each open list costs a request.
 */
export function ContributionList({ categoryId }: { categoryId: number }) {
  const { t, i18n } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const settings = useSelector(
    (state: RootState) => state.userSettings.settings,
  );
  const currency = (settings?.currency || "EUR") as Currency;
  const { data, isLoading } = useFetchCategoryContributions(categoryId, isOpen);

  const money = (value: number) =>
    currencyService.formatCurrency(Math.abs(value), currency, false).formatted;

  const day = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? String(value).slice(0, 10)
      : date.toLocaleDateString(i18n.language, {
          year: "numeric",
          month: "short",
          day: "numeric",
        });
  };

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setIsOpen((previous) => !previous)}
        aria-expanded={isOpen}
        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 transition-colors hover:text-teal-600 dark:text-slate-400 dark:hover:text-teal-400"
      >
        <ChevronRight
          className={`h-3.5 w-3.5 transition-transform ${
            isOpen ? "rotate-90" : ""
          }`}
        />
        {isOpen
          ? t("budgets.hideContributions")
          : t("budgets.showContributions")}
        {isOpen && data?.length ? ` (${data.length})` : ""}
      </button>

      {isOpen && (
        <div className="mt-2">
          {isLoading && (
            <p className="text-xs text-slate-500 dark:text-slate-400">…</p>
          )}
          {!isLoading && (data?.length ?? 0) === 0 && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t("budgets.noContributions")}
            </p>
          )}
          {!isLoading && (data?.length ?? 0) > 0 && (
            <ul className="space-y-1">
              {(data ?? []).map((row) => (
                <li
                  key={row.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/70 px-2 py-1.5 dark:border-white/10"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium">
                      {row.description}
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      {day(row.date)}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs font-semibold">
                    {money(row.amount)}
                  </span>
                  <EditTransaction
                    transaction={{
                      id: row.id,
                      date: row.date,
                      description: row.description,
                      category: row.category,
                      amount: row.amount,
                      recurrence: null,
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
