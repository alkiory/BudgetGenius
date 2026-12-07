import { useFetchBudgets } from "@adapters/query/dashboard";
import { RootState } from "@adapters/store/rootStore";
import { AnimatedNumber } from "@presentation/components/ui/animated-number";
import { OverBudgetIcon } from "@presentation/components/ui/budget-status";
import {
  budgetOverage,
  budgetProgressRatio,
  isSpendingBudget,
  sortBudgetsByUrgency,
} from "@presentation/utils/budget-urgency";
import getColorBasedOnEndDate from "@presentation/utils/colorGeneratorBasedOnDate";
import { Currency, currencyService } from "@presentation/utils/currencyService";
import { RoutePaths } from "@presentation/utils/routes";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import { Link } from "react-router";
import Loader from "../loader";

export function BudgetProgress({
  scope,
}: {
  /** `group` reads the budgets the family published instead of the caller's. */
  scope?: "personal" | "group";
} = {}) {
  const { t } = useTranslation();
  const { data: budgets, isLoading, isSuccess } = useFetchBudgets(scope);
  const userSetting = useSelector((state: RootState) => state.userSettings);

  const { settings } = userSetting;

  // The widget answers "what needs my attention", not "what did I create
  // last": over-budget budgets first, then the ones closest to their limit.
  // Only the top three are rendered, keeping the card at a glance.
  const displayedBudgets = sortBudgetsByUrgency(budgets ?? []).slice(0, 3);
  const hasOverBudget = displayedBudgets.some(
    (budget) => budgetOverage(budget) > 0,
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
        {scope !== "group" && (
          <Link
            to={RoutePaths.App + "/" + RoutePaths.Budgets}
            className="shrink-0 text-xs font-medium text-teal-600 transition hover:text-teal-500 hover:underline dark:text-teal-300"
          >
            {t("dashboard.manageBudgets")}
          </Link>
        )}
      </div>
      <div className="space-y-4">
        {isLoading && <Loader />}
        {isSuccess && displayedBudgets.length > 0 ? (
          displayedBudgets.map((budget) => {
            // The label reports the real percentage (e.g. 143%) even though
            // the bar itself cannot grow past its track; the amount above the
            // limit is shown next to it so the excess is not flattened to
            // "100% over".
            const percentage = Math.round(budgetProgressRatio(budget) * 100);
            const barWidth = Math.min(Math.max(percentage, 0), 100);
            const overage = budgetOverage(budget);
            const isSavings = !isSpendingBudget(budget);
            // Savings goals cannot exceed their target; reaching it is
            // success, so no red over-budget treatment.
            const isOverBudget = overage > 0;

            const targetCurrency = (settings?.currency || "EUR") as Currency;

            const formatMoney = (value: number) =>
              currencyService.formatCurrency(value, targetCurrency, false)
                .formatted;

            return (
              <div key={budget.id}>
                <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="min-w-0 text-sm font-medium">
                    {budget.name}
                  </span>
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
                    style={{ width: `${barWidth}%` }}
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
                    {percentage}%
                    {isOverBudget &&
                      ` · ${t("dashboard.overBy", {
                        amount: formatMoney(overage),
                      })}`}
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
