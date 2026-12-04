import { useLocale } from "@adapters/hooks/useLocale";
import {
  useFetchDashboard,
  useFetchExpenseCategories,
} from "@adapters/query/dashboard";
import { useGetSettings } from "@adapters/query/userQuery";
import { setSettingsAction } from "@adapters/slices/user-settings/settingsSlice";
import { RootState } from "@adapters/store/rootStore";
import { BudgetProgress } from "@presentation/components/dashboard/budget-progress";
import DashboardLoading from "@presentation/components/dashboard/dashboard-loading";
import { DeferredExpenseCategories } from "@presentation/components/dashboard/deferred-expense-categories";
import { OverviewCard } from "@presentation/components/dashboard/overview/overview-card";
import { RecentTransactions } from "@presentation/components/dashboard/recent-transactions";
import { PageHeader } from "@presentation/components/ui/page-header";
import {
  currencyService,
  toCurrency,
} from "@presentation/utils/currencyService";
import { getTimeOfDay, pickRandomGreeting } from "@presentation/utils/greeting";
import { useEffect, useMemo } from "react";
import { Trans, useTranslation } from "react-i18next";
import { useDispatch, useSelector } from "react-redux";

export default function DashboardPage() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const user = useSelector((state: RootState) => state.auth.user);

  const { data: userSettings } = useGetSettings();

  const { data: overview } = useFetchDashboard();

  const { data: breackdown } = useFetchExpenseCategories();

  // The currency chosen during onboarding (EUR by default) drives every
  // amount on the page, including the expense-breakdown chart. Falls
  // back to EUR until `/user-settings` resolves.
  const targetCurrency = toCurrency(userSettings?.currency);

  // Shared dashboard-wide locale. Reads `state.userSettings.settings.locale`
  // (BCP-47 tag) via the same `useLocale()` hook used by the four
  // sibling files, so the page and its five presentational children
  // cannot drift between two sources. `"en-US"` is the fallback while
  // the sync effect below runs on first render.
  const locale = useLocale();

  const rawBreackdownCategories = breackdown?.byCategory;

  const rawBreackdownLargest = breackdown?.largest?.value
    ? {
        largest: {
          name: breackdown.largest.name,
          value: breackdown.largest.value,
        },
      }
    : {
        largest: {
          name: t("common.noData"),
          value: 0,
        },
      };

  const formattedBreackdown = {
    total: currencyService.formatCurrency(
      breackdown?.total ?? 0,
      targetCurrency,
      false,
    ),
  };

  useEffect(() => {
    if (user && userSettings) {
      dispatch(setSettingsAction(userSettings));
    }
  }, [dispatch, user, userSettings]);

  const timeOfDay = useMemo(() => getTimeOfDay(), []);
  const greetingSeed = useMemo(() => Math.random(), []);
  const welcomeGreeting = useMemo(() => {
    const candidates = t(`dashboard.greetings.${timeOfDay}`, {
      returnObjects: true,
    });
    const messages = Array.isArray(candidates)
      ? candidates.filter((item): item is string => typeof item === "string")
      : [];
    return pickRandomGreeting(messages, () => greetingSeed);
  }, [t, timeOfDay, greetingSeed]);

  // Only the first load owns the full-page skeleton. A background refetch
  // (after a transaction is added, for instance) keeps the page mounted so
  // the totals can count from their previous value instead of being repainted.
  if (!overview) {
    return <DashboardLoading />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("dashboard.title")}
        description={
          <Trans
            i18nKey="dashboard.welcomeBack"
            values={{
              name: user?.name ?? "",
              greeting: welcomeGreeting,
            }}
            components={{
              highlight: (
                <span className="font-semibold text-emerald-600 dark:text-emerald-400" />
              ),
            }}
          />
        }
      />

      <OverviewCard
        balance={overview?.balance ?? 0}
        income={overview?.income ?? 0}
        expenses={overview?.expenses ?? 0}
        currency={targetCurrency}
        period={overview?.period ?? new Date()}
      />

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        <div className="md:col-span-2 lg:col-span-2">
          <RecentTransactions />
        </div>

        <div className="md:col-span-2 lg:col-span-1">
          <BudgetProgress />
        </div>
      </div>

      <div className="grid gap-6">
        <DeferredExpenseCategories
          total={formattedBreackdown.total.formatted}
          byCategory={rawBreackdownCategories ?? []}
          largest={{
            name: rawBreackdownLargest?.largest.name,
            value: rawBreackdownLargest?.largest.value,
          }}
          currency={targetCurrency}
          timezone={userSettings?.timezone ?? "Europe/Paris"}
          period={breackdown?.period ?? new Date().toLocaleDateString(locale)}
        />
      </div>
    </div>
  );
}
