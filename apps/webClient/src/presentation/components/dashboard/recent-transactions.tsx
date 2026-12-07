import { useUserSettings } from "@adapters/hooks/useUserSettings";
import { useFetchRecentSummary } from "@adapters/query/dashboard";
import {
  DollarSign,
  ShoppingBag,
  Home,
  Utensils,
  Heart,
  Car,
  ShoppingCart,
  Banknote,
  Pizza,
  Film,
  Plus,
  Wallet,
  Landmark,
  Bus,
  Wifi,
  Activity,
} from "@presentation/components/ui/animated-icons";
import { AnimatedNumber } from "@presentation/components/ui/animated-number";
import { TransactionTypeBadge } from "@presentation/components/ui/transaction-type-badge";
import { Currency, currencyService } from "@presentation/utils/currencyService";
import { RoutePaths } from "@presentation/utils/routes";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

// Mapeo de categorías a iconos
const CATEGORY_ICONS: Record<string, React.FC<{ className?: string }>> = {
  Shopping: ShoppingBag,
  Income: DollarSign,
  "Food & Drink": Utensils,
  Housing: Home,
  Entertainment: Film,
  Transportation: Car,
  Utilities: Wifi,
  Healthcare: Activity,
  Other: Wallet,
  Rent: Home,
  Salary: Banknote,
  Dining: Pizza,
  Groceries: ShoppingCart,
  Insurance: Landmark,
  "Public Transport": Bus,
  Donation: Heart,
};

// Colores y fondos para los iconos
const CATEGORY_STYLES: Record<string, { color: string; bg: string }> = {
  Income: {
    color: "text-emerald-500",
    bg: "bg-emerald-100 dark:bg-emerald-900",
  },
  Shopping: { color: "text-blue-500", bg: "bg-blue-100 dark:bg-blue-900" },
  Food: { color: "text-amber-500", bg: "bg-amber-100 dark:bg-amber-900" },
  Housing: { color: "text-teal-400", bg: "bg-teal-500/10 dark:bg-teal-400/15" },
  default: { color: "text-slate-500", bg: "bg-slate-100 dark:bg-slate-700" },
  Transportation: {
    color: "text-cyan-500",
    bg: "bg-cyan-100 dark:bg-cyan-900",
  },
  Entertainment: { color: "text-pink-500", bg: "bg-pink-100 dark:bg-pink-900" },
  Utilities: {
    color: "text-yellow-500",
    bg: "bg-yellow-100 dark:bg-yellow-900",
  },
  Healthcare: { color: "text-rose-500", bg: "bg-rose-100 dark:bg-rose-900" },
};

export function RecentTransactions({
  scope,
}: {
  /** `group` reads the rows the family published instead of the caller's. */
  scope?: "personal" | "group";
} = {}) {
  const { t } = useTranslation();
  const getTransactionIcon = (category: string) => {
    const IconComponent = CATEGORY_ICONS[category] || Plus;
    const { color, bg } = CATEGORY_STYLES[category] || CATEGORY_STYLES.default;
    return { IconComponent, color, bg };
  };

  // Recent slice returned by GET /dashboard/recent-summary (already DESC).
  const { data, isSuccess } = useFetchRecentSummary(50, scope);

  // One Redux subscription covers both fields the card needs:
  // `settings?.currency` for the per-transaction amount formatter
  // and `settings?.locale` for the per-row date. The previous
  // version used `useSelector + useLocale()` + destructure (3
  // separate statements for 2 fields); `useUserSettings()` collapses
  // them.
  const settings = useUserSettings();
  const locale = settings?.locale || "en-US";

  const recentTransactions = (data?.transactions ?? []).slice(0, 3);

  const targetCurrency = (settings?.currency || "EUR") as Currency;
  const renderAmount = (raw: number) =>
    currencyService.formatCurrency(raw, targetCurrency);

  return (
    <div className="glass-panel hover-glow rounded-xl p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold">
          {t("dashboard.recentTransactions")}
        </h2>
        {scope !== "group" && (
          <Link
            to={`${RoutePaths.App}/${RoutePaths.Transactions}`}
            className="text-xs font-medium text-teal-600 transition hover:text-teal-500 hover:underline dark:text-teal-300"
          >
            {t("common.viewAll")}
          </Link>
        )}
      </div>

      <div className="space-y-4">
        {isSuccess && recentTransactions.length > 0 ? (
          <>
            {recentTransactions.map((transaction) => {
              const { IconComponent, color, bg } = getTransactionIcon(
                transaction.category,
              );
              return (
                <div
                  key={transaction.id}
                  className="glow-row group flex items-center justify-between rounded-xl border border-slate-200/60 bg-white/40 p-3 dark:border-white/[0.06] dark:bg-white/[0.02]"
                >
                  <div className="flex items-center gap-3">
                    <div className={`rounded-full p-2 ${bg}`}>
                      <IconComponent className={`h-5 w-5 ${color}`} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <TransactionTypeBadge amount={transaction.amount} />
                        <p className="font-medium">{transaction.description}</p>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {transaction.category} •{" "}
                        {new Date(transaction.date).toLocaleDateString(locale, {
                          year: "numeric",
                          month: "long",
                          day: "numeric",
                        })}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`font-medium tabular-nums ${
                      transaction.amount >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400"
                    }`}
                  >
                    <AnimatedNumber
                      value={transaction.amount}
                      format={(value) => renderAmount(value).formatted}
                      duration={700}
                    />
                  </span>
                </div>
              );
            })}
          </>
        ) : (
          <div className="glow-row flex items-center justify-between rounded-xl border border-slate-200/60 bg-white/40 p-3 dark:border-white/[0.06] dark:bg-white/[0.02]">
            <div className="flex items-center gap-3">
              <div className={`rounded-full p-2 ${CATEGORY_STYLES.default.bg}`}>
                <Plus className={`h-5 w-5 ${CATEGORY_STYLES.default.color}`} />
              </div>
              <div className="flex items-center justify-center">
                <span className="text-muted-foreground">
                  {t("dashboard.noTransactionsYet")}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
