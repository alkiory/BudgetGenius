import { EmailHealthAccount } from "@adapters/http/superadmin.repository";
import {
  useClearEmailBounce,
  useEmailHealth,
  useOptOutMarketing,
} from "@adapters/query/superadmin";
import Loader from "@presentation/components/loader";
import { Button } from "@presentation/components/ui/button";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { panel, useMutationError } from "./shared";

const badge = {
  permanent:
    "bg-amber-500/10 text-amber-600 dark:bg-amber-400/10 dark:text-amber-300",
  transient:
    "bg-slate-500/10 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300",
  complained:
    "bg-rose-500/10 text-rose-600 dark:bg-rose-400/10 dark:text-rose-300",
};

function Counter({ label, value }: { label: string; value: number }) {
  return (
    <div className={panel}>
      <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500">
        {label}
      </p>
      <p className="mt-1 text-2xl font-semibold text-slate-900 dark:text-white">
        {value.toLocaleString()}
      </p>
    </div>
  );
}

function AccountRow({ account }: { account: EmailHealthAccount }) {
  const { t, i18n } = useTranslation();
  const clearBounce = useClearEmailBounce();
  const optOut = useOptOutMarketing();
  const onError = useMutationError();

  const format = (iso: string) =>
    new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" }).format(
      new Date(iso),
    );

  // Resend labels the bounce; anything else is still a bounce, so it keeps a
  // neutral badge instead of disappearing from the list.
  const bounceLabel =
    account.bounceType === "Permanent"
      ? t("superadmin.emailHealth.permanent")
      : account.bounceType === "Transient"
        ? t("superadmin.emailHealth.transient")
        : t("superadmin.emailHealth.bouncedBadge");
  const bounceStyle =
    account.bounceType === "Permanent" ? badge.permanent : badge.transient;

  const name = [account.name, account.surname].filter(Boolean).join(" ");
  const details = [
    name || t("superadmin.emailHealth.unknownAccount"),
    account.bouncedAt &&
      t("superadmin.emailHealth.bouncedOn", {
        date: format(account.bouncedAt),
      }),
    account.complainedAt &&
      t("superadmin.emailHealth.complainedOn", {
        date: format(account.complainedAt),
      }),
    account.lastCampaign &&
      t("superadmin.emailHealth.campaign", { subject: account.lastCampaign }),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="flex flex-col gap-2 border-t border-slate-200/70 py-3 first:border-t-0 dark:border-white/[0.06] sm:flex-row sm:items-start sm:gap-3">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-sm font-medium text-slate-900 dark:text-white">
            {account.email}
          </span>
          {account.bouncedAt && (
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${bounceStyle}`}
            >
              {bounceLabel}
            </span>
          )}
          {account.complainedAt && (
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${badge.complained}`}
            >
              {t("superadmin.emailHealth.complainedBadge")}
            </span>
          )}
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {details}
        </p>
      </div>

      {/* On narrow screens this drops under the account instead of sitting at
          the right edge, where the floating action buttons cover it. */}
      <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
        <span className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
          {account.marketingEmails
            ? t("superadmin.emailHealth.marketingOn")
            : t("superadmin.emailHealth.marketingOff")}
        </span>
        {account.bouncedAt && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={clearBounce.isPending}
            title={t("superadmin.emailHealth.clearBounceHint")}
            onClick={() =>
              clearBounce.mutate(account.id, {
                onSuccess: () =>
                  toast.success(t("superadmin.emailHealth.bounceCleared")),
                onError,
              })
            }
          >
            {t("superadmin.emailHealth.clearBounce")}
          </Button>
        )}
        {account.marketingEmails && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={optOut.isPending}
            title={t("superadmin.emailHealth.optOutHint")}
            onClick={() =>
              optOut.mutate(account.id, {
                onSuccess: () =>
                  toast.success(t("superadmin.emailHealth.marketingOffToast")),
                onError,
              })
            }
          >
            {t("superadmin.emailHealth.optOut")}
          </Button>
        )}
      </div>
    </div>
  );
}

export function EmailHealthTab() {
  const { t } = useTranslation();
  const { data, isLoading } = useEmailHealth();

  if (isLoading) return <Loader />;

  const counts = data?.counts;
  const accounts = data?.accounts ?? [];
  const hidden = counts ? Math.max(counts.accounts - accounts.length, 0) : 0;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Counter
          label={t("superadmin.emailHealth.accounts")}
          value={counts?.accounts ?? 0}
        />
        <Counter
          label={t("superadmin.emailHealth.bounced")}
          value={counts?.bounced ?? 0}
        />
        <Counter
          label={t("superadmin.emailHealth.complained")}
          value={counts?.complained ?? 0}
        />
      </div>

      <div className={panel}>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t("superadmin.emailHealth.hint")}
        </p>

        <div className="mt-3">
          {accounts.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t("superadmin.emailHealth.empty")}
            </p>
          ) : (
            accounts.map((account) => (
              <AccountRow key={account.id} account={account} />
            ))
          )}
        </div>

        {hidden > 0 && (
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            {t("superadmin.emailHealth.hidden", { count: hidden })}
          </p>
        )}
      </div>
    </div>
  );
}
