/* eslint-disable @typescript-eslint/no-explicit-any */
import { RootState } from "@adapters/store/rootStore";
import Loader from "@presentation/components/loader";
import {
  TrendingUp,
  ArrowDownUp,
  PieChartIcon,
  BarChart3,
  Wallet,
} from "@presentation/components/ui/animated-icons";
import { AnimatedNumber } from "@presentation/components/ui/animated-number";
import { CategoryViewToggle } from "@presentation/components/ui/category-view-toggle";
import {
  CATEGORY_GROUP_LIMIT,
  summarizeCategories,
  toCategorySlices,
} from "@presentation/utils/category-groups";
import {
  chartAxisProps,
  chartGridProps,
  chartTooltipProps,
} from "@presentation/utils/chart-theme";
import { Currency, currencyService } from "@presentation/utils/currencyService";
import { translateCategory } from "@presentation/utils/display-translations";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import { Link } from "react-router";
import { APP_PATHS } from "@presentation/utils/routes";
import {
  ResponsiveContainer,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  Bar,
  Pie,
  Cell,
  BarChart,
  PieChart,
} from "recharts";
import { ChartContainer } from "./inner-componets";
import SummaryCard from "./summary-card";

interface OverviewTabProps {
  isLoadingOverview: boolean;
  isLoadingInsights: boolean;
  highestSpendingMonth: any;
  timeframe: string;
  timeframeText: Record<string, string>;
  overview: any;
  totalIncome: number;
  totalExpenses: number;
  balanceAmount: number;
  savingsRate: number;
  hasData: boolean;
  topCategory: any;
  categories: any;
  insights: any;
}

export default function OverviewTab({
  isLoadingOverview,
  isLoadingInsights,
  highestSpendingMonth,
  timeframe,
  timeframeText,
  overview,
  totalIncome,
  totalExpenses,
  balanceAmount,
  savingsRate,
  hasData,
  topCategory,
  categories,
  insights,
}: OverviewTabProps) {
  const { t } = useTranslation();
  const userSetting = useSelector((state: RootState) => state.userSettings);
  const { settings } = userSetting;
  const targetCurrency = (settings?.currency || "EUR") as Currency;
  const formatCurrency = (value: number) =>
    currencyService.formatCurrency(value, targetCurrency, false).formatted;
  const formatBalance = (value: number) => {
    const formatted = formatCurrency(value);
    return value < 0 ? `-${formatted}` : formatted;
  };

  const [grouped, setGrouped] = useState(true);

  // A long tail of categories turns the donut and its legend into clutter, so
  // the default view keeps the biggest ones and folds the rest into "others".
  const slices = useMemo(
    () =>
      toCategorySlices(categories ?? [], (entry: any) => ({
        name: String(entry.name ?? entry.category ?? ""),
        value: Number(entry.amount) || 0,
      })),
    [categories],
  );
  const categoryData = useMemo(
    () =>
      grouped
        ? summarizeCategories(slices, CATEGORY_GROUP_LIMIT, t("charts.other"))
        : slices,
    [grouped, slices, t],
  );

  if (!hasData) {
    return (
      <div className="glass-panel hover-glow rounded-xl p-8 text-center">
        <h3 className="text-lg font-semibold">
          {t("reports.emptyTitle")}
        </h3>
        <p className="mx-auto mt-2 max-w-lg text-sm text-slate-500 dark:text-slate-400">
          {t("reports.emptyBody")}
        </p>
        <Link
          to={APP_PATHS.transactions}
          className="mt-4 inline-flex items-center justify-center rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-teal-500"
        >
          {t("reports.addMovement")}
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {isLoadingOverview && <Loader />}
      <div className="card-grid grid gap-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <SummaryCard
          title={t("reports.totalIncome")}
          value={<AnimatedNumber value={totalIncome} format={formatCurrency} />}
          icon={TrendingUp}
          color="green"
          subtitle={timeframeText[timeframe]}
        />

        <SummaryCard
          title={t("reports.totalExpenses")}
          value={
            <AnimatedNumber value={totalExpenses} format={formatCurrency} />
          }
          icon={ArrowDownUp}
          color="red"
          subtitle={timeframeText[timeframe]}
        />

        <SummaryCard
          title={t("reports.balance")}
          value={
            <AnimatedNumber value={balanceAmount} format={formatBalance} />
          }
          icon={Wallet}
          color="teal"
          subtitle={timeframeText[timeframe]}
        />

        <SummaryCard
          title={t("reports.savingsRate")}
          value={`${savingsRate}%`}
          icon={PieChartIcon}
          color="blue"
          subtitle={timeframeText[timeframe]}
        />

        <SummaryCard
          title={t("reports.topSpending")}
          value={topCategory?.category || t("reports.nA")}
          icon={BarChart3}
          color="teal"
          subtitle={
            topCategory
              ? formatCurrency(topCategory.amount) + " " + t("reports.spent")
              : ""
          }
        />
      </div>

      <div className="card-grid grid gap-6 md:grid-cols-2">
        <ChartContainer title={t("reports.incomeExpensesTab")}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={overview?.monthly || []}>
              <CartesianGrid {...chartGridProps} />
              <XAxis dataKey="month" {...chartAxisProps} />
              <YAxis {...chartAxisProps} />
              <Tooltip
                {...chartTooltipProps}
                formatter={(value) => [formatCurrency(Number(value)), ""]}
              />
              <Legend />
              <Bar
                dataKey="income"
                name={t("reports.totalIncome")}
                fill="#10b981"
              />
              <Bar
                dataKey="expenses"
                name={t("reports.totalExpenses")}
                fill="#f43f5e"
              />
            </BarChart>
          </ResponsiveContainer>
        </ChartContainer>

        <ChartContainer
          title={t("reports.spendingByCategory")}
          action={
            <CategoryViewToggle
              grouped={grouped}
              onToggle={() => setGrouped((value) => !value)}
            />
          }
        >
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={categoryData}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="45%"
                outerRadius={80}
                label={false}
                labelLine={false}
              >
                {categoryData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip
                {...chartTooltipProps}
                cursor={false}
                formatter={(value) => formatCurrency(Number(value))}
              />
              <Legend
                formatter={(value) => translateCategory(String(value), t)}
              />
            </PieChart>
          </ResponsiveContainer>
        </ChartContainer>
      </div>

      {/* Insights */}
      {isLoadingInsights && <Loader />}
      {insights && (
        <div className="glass-panel hover-glow rounded-xl p-6">
          <h3 className="mb-4 text-lg font-medium">
            {t("reports.financialInsights")}
          </h3>
          <div className="card-grid grid gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-slate-200/70 bg-white/40 p-4 dark:border-white/[0.06] dark:bg-white/[0.02]">
              <h4 className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t("reports.highestSpendingMonthLabel")}
              </h4>
              <p className="mt-1 text-2xl font-bold">
                {highestSpendingMonth?.month}
              </p>
              <p className="mt-1 text-sm tabular-nums text-slate-500 dark:text-slate-400">
                <AnimatedNumber
                  value={Number(highestSpendingMonth?.expenses) || 0}
                  format={formatCurrency}
                  duration={700}
                />{" "}
                {t("reports.spent")}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200/70 bg-white/40 p-4 dark:border-white/[0.06] dark:bg-white/[0.02]">
              <h4 className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t("reports.averageMonthlyExpenses")}
              </h4>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                <AnimatedNumber
                  value={Number(insights.data.averageAmountExpenses) || 0}
                  format={formatCurrency}
                  duration={700}
                />
              </p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {t("reports.perMonth")}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200/70 bg-white/40 p-4 dark:border-white/[0.06] dark:bg-white/[0.02]">
              <h4 className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t("reports.expenseToIncomeRatio")}
              </h4>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                <AnimatedNumber
                  value={Number(insights.data.expenseToIncomeRatio) || 0}
                  format={(value) => `${Math.round(value)}%`}
                  duration={700}
                />
              </p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {t("reports.lowerIsBetter")}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
