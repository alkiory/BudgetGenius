import { RootState } from "@adapters/store/rootStore";
import { AlertTriangle } from "@presentation/components/ui/animated-icons";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";

/**
 * Delivery problems are invisible to the reader: a reset link that never
 * arrives looks like a slow server, not like a mailbox that rejects our mail.
 * The webhook (11.5) stamps `emailBouncedAt` / `emailComplainedAt` on the
 * account, `/user/profile` returns them, and this notice says it in the place
 * where the address is shown.
 *
 * Renders nothing for accounts without a problem, so the profile stays as it
 * was for everybody else.
 */
const formatDay = (value: string | null | undefined, locale: string) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(date);
};

export function EmailDeliveryNotice() {
  const { t, i18n } = useTranslation();
  const user = useSelector((state: RootState) => state.auth.user);

  const complained = Boolean(user?.emailComplainedAt);
  const bounced = Boolean(user?.emailBouncedAt);

  if (!user || (!complained && !bounced)) {
    return null;
  }

  const bouncedOn = formatDay(user.emailBouncedAt, i18n.language);
  const permanent = user.emailBounceType === "Permanent";

  return (
    <div
      role={complained ? "alert" : "status"}
      className={`flex items-start gap-3 rounded-xl border p-4 text-sm ${
        complained
          ? "border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200"
          : "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200"
      }`}
    >
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 space-y-1">
        <p className="font-semibold">{t("profile.emailDeliveryTitle")}</p>
        {bounced && (
          <>
            <p>
              {t("profile.emailBounceBody", { email: user.email })}{" "}
              {permanent
                ? t("profile.emailBouncePermanent")
                : t("profile.emailBounceTransient")}
            </p>
            {bouncedOn && (
              <p className="text-xs opacity-80">
                {t("profile.emailBounceDate", { date: bouncedOn })}
              </p>
            )}
          </>
        )}
        {complained && <p>{t("profile.emailComplaintBody")}</p>}
      </div>
    </div>
  );
}
