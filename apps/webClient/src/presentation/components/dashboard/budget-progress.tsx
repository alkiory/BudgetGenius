import { useFetchBudgets } from "@adapters/query/dashboard";
import { RootState } from "@adapters/store/rootStore";
import { AnimatedNumber } from "@presentation/components/ui/animated-number";
import { OverBudgetIcon } from "@presentation/components/ui/budget-status";
import getColorBasedOnEndDate from "@presentation/utils/colorGeneratorBasedOnDate";
import { Currency, currencyService } from "@presentation/utils/currencyService";
import { RoutePaths } from "@presentation/utils/routes";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import { Link } from "react-router";
import Loader from "../loader";

export function BudgetProgress() {
  const { t } = useTranslation();
  const { data: budgets, isLoading, isSuccess } = useFetchBudgets();
  const userSetting = useSelector((state: RootState) => state.userSettings);

  const { settings } = userSetting;

  const displayedBudgets = budgets?.slice(-1 * 3) || [];
  const hasOverBudget = displayedBudgets.some(
    (b) => b.type !== "savings" && b.totalSpent > b.totalAllocated,
  );

  return (
    <div
      className={`glass-panel hover-glow rounded-xl p-6 ${
        hasOverBudget ? "border-rose-400/35 dark:border-rose-400/25" : ""
      }`}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex min-w-0 items-center gap-2">
          <OverBudgetIcon isOverBudget={hasOverBudget} size="md" />
          <h2 className="min-w-0 text-lg font-semibold leading-tight">
            {t("dashboard.budgetProgress")}
          </h2>
        </div>
        <Link
          to={RoutePaths.App + "/" + RoutePaths.Budgets}
          className="shrink-0 text-xs font-medium text-teal-600 transition hover:text-teal-500 hover:underline dark:text-teal-300"
        >
          {t("dashboard.manageBudgets")}
        </Link>
      </div>
      <div className="space-y-4">
        {isLoading && <Loader />}
        {isSuccess && budgets?.length > 0 ? (
          budgets?.slice(-1 * 3)?.map((budget) => {
            const percentage = Math.min(
              Math.round((budget.totalSpent / budget.totalAllocated) * 100),
              100,
            );
            const isSavings = budget.type === "savings";
            // Savings goals cannot exceed their target; reaching it is
            // success, so no red over-budget treatment.
            const isOverBudget =
              !isSavings && budget.totalSpent > budget.totalAllocated;

            const targetCurrency = (settings?.currency || "EUR") as Currency;

            const formatMoney = (value: number) =>
              currencyService.formatCurrency(value, targetCurrency, false)
                .formatted;

            return (
              <div key={budget.id}>
                <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="min-w-0 text-sm font-medium">{budget.name}</span>
                  <span className="shrink-0 whitespace-nowrap text-sm tabular-nums text-slate-500 dark:text-slate-400">
                    <AnimatedNumber
                      value={budget.totalSpent}
                      format={formatMoney}
                      duration={700}
                    />
                    {" / "}
                    <AnimatedNumber
                      value={budget.totalAllocated}
                      format={formatMoney}
                      duration={700}
                    />
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/70 dark:bg-white/[0.07]">
                  <div
                    className={`h-2 rounded-full progress-shim ${
                      isSavings
                        ? "bg-emerald-500"
                        : isOverBudget
                        ? "bg-rose-500"
                        : getColorBasedOnEndDate(budget.endDate)
                    }`}
                    style={{ width: `${percentage}%` }}
                  ></div>
                </div>
                <div className="mt-1 flex justify-between text-xs">
                  {/*
                    The previous layout included a second `<span>`
                    rendering `${Math.max(formattedAllocated.amount -
                    formattedSpent.amount, 0)} ${t("dashboard.left")}`
                    below the bar. That output had two problems: (a)
                    `.amount` returns the raw `number` from the
                    formatter (e.g. `1500.3399999999998`), bypassing
                    `currencyService` and surfacing JS floating-point
                    noise, and (b) it duplicated the limit/spend info
                    already shown above the bar. The replacement
                    keeps just the progress percentage + the over-
                    budget label, which is what the dashboard widget
                    is meant to communicate at a glance.
                   */}
                  <span
                    className={
                      isOverBudget
                        ? "text-rose-500 dark:text-rose-400"
                        : "text-slate-500 dark:text-slate-400"
                    }
                  >
                    {percentage}% {isOverBudget && t("dashboard.overBudget")}
                  </span>
                </div>
              </div>
            );
          })
        ) : (
          <div className="flex items-center justify-center">
            <span className="text-muted-foreground">
              {t("dashboard.noBudgetsYet")}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
