import { useFetchBudgets } from "@adapters/query/dashboard";
import { RootState } from "@adapters/store/rootStore";
import { Budget } from "@domain/dashboard/budgets/budget.entity";
import Loader from "@presentation/components/loader";
import { ChevronRight } from "@presentation/components/ui/animated-icons";
import { budgetProgressRatio } from "@presentation/utils/budget-urgency";
import {
  Currency,
  currencyService,
} from "@presentation/utils/currencyService";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import { BudgetDetail } from "./budget-detail";
import { BudgetModal } from "./budget-modal";

/**
 * The budgets the family published, with the detail open underneath.
 *
 * The detail is the same component the Budgets page uses, which is what keeps
 * a member able to add an expense to somebody else's budget: the owner keeps
 * the structure, everyone in the family can contribute. Opening it from here
 * rather than from `/budgets` is deliberate — that page lists only the
 * caller's own plan now.
 */
export function SharedBudgets() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data: budgets, isLoading } = useFetchBudgets("group");
  const settings = useSelector((state: RootState) => state.userSettings)
    ?.settings;
  const currency = (settings?.currency || "EUR") as Currency;

  const [selectedId, setSelectedId] = useState<string | number | null>(null);
  const [editing, setEditing] = useState<Budget | undefined>(undefined);

  const selected = (budgets ?? []).find((budget) => budget.id === selectedId);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["budgets"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  };

  const money = (value: number) =>
    currencyService.formatCurrency(value, currency, false).formatted;

  return (
    <section className="glass-panel rounded-xl p-6">
      <h2 className="text-lg font-semibold">
        {t("groupDashboard.sharedBudgets")}
      </h2>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        {t("groupDashboard.sharedBudgetsHint")}
      </p>

      {isLoading && <Loader />}

      {!isLoading && (budgets?.length ?? 0) === 0 && (
        <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
          {t("groupDashboard.noSharedBudgets")}
        </p>
      )}

      <ul className="mt-4 space-y-2">
        {(budgets ?? []).map((budget) => {
          const percentage = Math.round(budgetProgressRatio(budget) * 100);
          const isSelected = selectedId === budget.id;
          return (
            <li key={budget.id}>
              <button
                type="button"
                onClick={() => setSelectedId(isSelected ? null : budget.id)}
                aria-expanded={isSelected}
                className={`w-full rounded-xl border p-3 text-left transition ${
                  isSelected
                    ? "border-teal-400/60 bg-teal-500/5"
                    : "border-slate-200/60 hover:border-teal-400/40 dark:border-white/[0.06]"
                }`}
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate font-medium">
                    {budget.name}
                  </span>
                  <ChevronRight
                    className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                      isSelected ? "rotate-90" : ""
                    }`}
                  />
                </span>
                <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">
                  {budget.owner?.name
                    ? `${t("budgets.sharedBy", { name: budget.owner.name })} · `
                    : ""}
                  {money(budget.totalSpent)} / {money(budget.totalAllocated)} ·{" "}
                  {percentage}%
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {selected && (
        <div className="mt-6 border-t border-slate-200/70 pt-5 dark:border-white/[0.07]">
          <BudgetDetail
            selectedBudget={selected}
            onEditBudget={setEditing}
            refetchBudgets={refresh}
          />
        </div>
      )}

      <BudgetModal
        isOpen={!!editing}
        onClose={() => setEditing(undefined)}
        budget={editing}
        refetchBudgets={refresh}
      />
    </section>
  );
}
