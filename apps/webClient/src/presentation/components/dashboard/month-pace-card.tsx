import { useUserSettings } from "@adapters/hooks/useUserSettings";
import { useFetchBudgets } from "@adapters/query/dashboard";
import {
  Clock,
  Info,
  Sparkles,
} from "@presentation/components/ui/animated-icons";
import { AnimatedNumber } from "@presentation/components/ui/animated-number";
import { InfoBubble } from "@presentation/components/ui/info-bubble";
import { Currency, currencyService } from "@presentation/utils/currencyService";
import { openFinny } from "@presentation/utils/finny-events";
import {
  computeMonthPace,
  type MonthPaceStatus,
} from "@presentation/utils/month-pace";
import { RoutePaths } from "@presentation/utils/routes";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import Loader from "../loader";

const STATUS_STYLES: Record<MonthPaceStatus, string> = {
  "on-track":
    "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  tight:
    "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  over: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
};

const BAR_STYLES: Record<MonthPaceStatus, string> = {
  "on-track": "bg-emerald-500",
  tight: "bg-amber-500",
  over: "bg-rose-500",
};

const STATUS_LABEL_KEYS: Record<MonthPaceStatus, string> = {
  "on-track": "onTrack",
  tight: "tight",
  over: "over",
};

/**
 * A hint, not a control: the explanation rides on `title` for pointer users
 * and on `aria-label` for assistive tech, without adding a popover that could
 * overflow the card on narrow screens.
 */
function InfoHint({ text }: { text: string }) {
  return (
    <span
      role="img"
      aria-label={text}
      title={text}
      className="ml-0.5 inline-flex shrink-0 align-middle text-slate-400 dark:text-slate-500"
    >
      <Info className="h-3.5 w-3.5" aria-hidden="true" />
    </span>
  );
}

function PaceStat({
  label,
  hint,
  children,
}: {
  label: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <div>
      <dt className="flex items-center text-[10px] font-medium uppercase tracking-[0.14em] text-slate-600 dark:text-slate-300">
        {label}
        <InfoHint text={hint} />
      </dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums">{children}</dd>
    </div>
  );
}

/**
 * Month pace at a glance: the month's spending (the same aggregate as the
 * "Total expenses" card) against the share of the spending budgets that falls
 * inside this month, the days left, and where the month closes if the current
 * daily rate holds. It reads the same `budgets` query as the budget widget,
 * so a shared-budget change refreshes both at once.
 */
export function MonthPaceCard({ monthSpent }: { monthSpent: number }) {
  const { t } = useTranslation();
  const { data: budgets, isLoading } = useFetchBudgets();
  const settings = useUserSettings();

  const targetCurrency = (settings?.currency || "EUR") as Currency;
  const formatMoney = (value: number) =>
    currencyService.formatCurrency(value, targetCurrency, false).formatted;

  const pace = computeMonthPace({
    budgets,
    spent: monthSpent,
    timeZone: settings?.timezone,
  });
  const hasBudget = pace.monthBudgets > 0 && pace.budgeted > 0;

  if (!hasBudget) {
    return (
      <section className="card-grid glass-panel hover-glow rounded-xl p-6">
        <div className="flex items-center gap-2">
          <Clock className="h-5 w-5 shrink-0 text-teal-600 dark:text-teal-300" />
          <h2 className="text-lg font-semibold">
            {t("dashboard.monthPace.title")}
          </h2>
        </div>
        {isLoading ? (
          <Loader />
        ) : (
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium">
                {t("dashboard.monthPace.emptyTitle")}
              </p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {t("dashboard.monthPace.emptyBody")}
              </p>
            </div>
            <Link
              to={`${RoutePaths.App}/${RoutePaths.Budgets}`}
              className="shrink-0 rounded-lg bg-teal-600 px-4 py-2 text-center text-sm font-medium text-white transition hover:bg-teal-500"
            >
              {t("dashboard.monthPace.createBudget")}
            </Link>
          </div>
        )}
      </section>
    );
  }

  const percentage = Math.round((pace.spent / pace.budgeted) * 100);
  const barWidth = Math.min(Math.max(percentage, 0), 100);
  const difference =
    Math.round(Math.abs(pace.projected - pace.budgeted) * 100) / 100;
  const projectionMessage =
    pace.projected > pace.budgeted
      ? t("dashboard.monthPace.projectedOver", {
          amount: formatMoney(difference),
        })
      : pace.projected < pace.budgeted
      ? t("dashboard.monthPace.projectedUnder", {
          amount: formatMoney(difference),
        })
      : t("dashboard.monthPace.projectedExact");

  const askFinny = () => {
    openFinny(
      t("dashboard.monthPace.finnyPrompt", {
        spent: formatMoney(pace.spent),
        budget: formatMoney(pace.budgeted),
        days: pace.daysLeft,
        projected: formatMoney(pace.projected),
      }),
    );
  };

  return (
    <section className="card-grid glass-panel hover-glow rounded-xl p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Clock className="h-5 w-5 shrink-0 text-teal-600 dark:text-teal-300" />
            <h2 className="text-lg font-semibold">
              {t("dashboard.monthPace.title")}
            </h2>
            <InfoBubble
              label={t("dashboard.monthPace.info.method")}
              triggerLabel={t("dashboard.monthPace.info.open")}
            >
              <span className="block font-semibold text-slate-800 dark:text-slate-100">
                {t("dashboard.monthPace.info.scope")}
              </span>
              <span className="mt-1 block">
                {t("dashboard.monthPace.info.method")}
              </span>
              <Link
                to={`${RoutePaths.App}/${RoutePaths.Budgets}#ritmo-del-mes`}
                className="mt-2 inline-flex font-semibold text-teal-700 hover:underline dark:text-teal-300"
              >
                {t("dashboard.monthPace.info.detailsLink")}
              </Link>
            </InfoBubble>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t("dashboard.monthPace.subtitle")}
          </p>
        </div>
        <span
          className={`inline-flex shrink-0 items-center rounded-full border px-3 py-1 text-xs font-semibold ${
            STATUS_STYLES[pace.status]
          }`}
        >
          {t(`dashboard.monthPace.status.${STATUS_LABEL_KEYS[pace.status]}`)}
        </span>
      </div>

      <div className="mt-4">
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <span className="text-sm tabular-nums text-slate-600 dark:text-slate-300">
            {t("dashboard.monthPace.spentOf", {
              spent: formatMoney(pace.spent),
              budget: formatMoney(pace.budgeted),
            })}
          </span>
          <span
            className={`text-sm font-semibold tabular-nums ${
              pace.status === "over"
                ? "text-rose-600 dark:text-rose-400"
                : pace.status === "tight"
                ? "text-amber-600 dark:text-amber-400"
                : "text-emerald-600 dark:text-emerald-400"
            }`}
          >
            {percentage}%
          </span>
        </div>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200/70 dark:bg-white/[0.07]">
          <div
            className={`h-2.5 rounded-full ${BAR_STYLES[pace.status]}`}
            style={{ width: `${barWidth}%` }}
          />
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <PaceStat
          label={t("dashboard.monthPace.spent")}
          hint={t("dashboard.monthPace.info.spent")}
        >
          <AnimatedNumber value={pace.spent} format={formatMoney} />
        </PaceStat>
        <PaceStat
          label={t("dashboard.monthPace.budget")}
          hint={t("dashboard.monthPace.info.budget")}
        >
          <AnimatedNumber value={pace.budgeted} format={formatMoney} />
        </PaceStat>
        <PaceStat
          label={t("dashboard.monthPace.daysLeft")}
          hint={t("dashboard.monthPace.info.daysLeft")}
        >
          {pace.daysLeft}
        </PaceStat>
        <PaceStat
          label={t("dashboard.monthPace.projected")}
          hint={t("dashboard.monthPace.info.projected")}
        >
          <AnimatedNumber value={pace.projected} format={formatMoney} />
        </PaceStat>
      </dl>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {projectionMessage}
        </p>
        <button
          type="button"
          onClick={askFinny}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-teal-500/30 bg-teal-500/10 px-3 py-1.5 text-xs font-semibold text-teal-700 transition hover:bg-teal-500/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 dark:text-teal-300"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {t("dashboard.monthPace.askFinny")}
        </button>
      </div>
    </section>
  );
}
