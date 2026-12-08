import { useFetchDashboard } from "@adapters/query/dashboard";
import { useFetchFamily } from "@adapters/query/family";
import { useGetSettings } from "@adapters/query/userQuery";
import { SharedBudgets } from "@presentation/components/dashboard/budgets/shared-budgets";
import DashboardLoading from "@presentation/components/dashboard/dashboard-loading";
import { OverviewCard } from "@presentation/components/dashboard/overview/overview-card";
import { SharedTransactions } from "@presentation/components/dashboard/shared-transactions";
import { PageHeader } from "@presentation/components/ui/page-header";
import { toCurrency } from "@presentation/utils/currencyService";
import { APP_PATHS } from "@presentation/utils/routes";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

/**
 * What the family shares, kept apart from the personal panel.
 *
 * `/app/dashboard` sums only the caller's own ledger from now on, so a
 * relative's movements can no longer look like the caller's. Everything the
 * members choose to publish — a budget or a movement marked to be shared —
 * shows up here instead.
 */
export default function GroupDashboardPage() {
  const { t } = useTranslation();
  const { data: family, isLoading } = useFetchFamily();
  const { data: settings } = useGetSettings();
  const { data: overview } = useFetchDashboard("group");

  const targetCurrency = toCurrency(settings?.currency);

  if (isLoading) {
    return <DashboardLoading />;
  }

  if (!family) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={t("groupDashboard.title")}
          // The shared copy interpolates the family name, which does not exist
          // for this account; a separate string keeps the placeholder from
          // reaching the screen.
          description={t("groupDashboard.descriptionNoFamily")}
        />
        <div className="glass-panel space-y-3 rounded-xl p-6">
          <p className="font-medium">{t("groupDashboard.notInGroupTitle")}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t("groupDashboard.notInGroupBody")}
          </p>
          <Link
            to={APP_PATHS.family}
            className="inline-block rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-teal-500"
          >
            {t("groupDashboard.notInGroupCta")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("groupDashboard.title")}
        description={t("groupDashboard.description", { family: family.name })}
      />

      <OverviewCard
        balance={overview?.balance ?? 0}
        income={overview?.income ?? 0}
        expenses={overview?.expenses ?? 0}
        currency={targetCurrency}
        period={overview?.period ?? new Date().toISOString()}
      />

      <p className="text-sm text-slate-500 dark:text-slate-400">
        {t("groupDashboard.howToShare")}
      </p>

      <div className="grid gap-6 xl:grid-cols-2">
        <SharedTransactions />
        <SharedBudgets />
      </div>
    </div>
  );
}
