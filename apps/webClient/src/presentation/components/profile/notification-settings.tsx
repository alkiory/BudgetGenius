import { useUserSettings } from "@adapters/hooks/useUserSettings";
import { updateSettingsAction } from "@adapters/slices/user-settings/settingsSlice";
import { updateUserSettings } from "@application/user/user.service";
import { UserSettings } from "@domain/user/userSettings";
import { errorToast, successToast } from "@presentation/utils/toast";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDispatch } from "react-redux";
import { Button } from "../ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "../ui/card";
import { Label } from "../ui/label";
import { Switch } from "../ui/switch";

type PreferenceKey =
  | "emailNotifications"
  | "budgetAlerts"
  | "transactionAlerts"
  | "marketingEmails";

/** Same values as the server defaults (migration 1800000000036). */
const DEFAULTS: Record<PreferenceKey, boolean> = {
  emailNotifications: true,
  budgetAlerts: true,
  transactionAlerts: false,
  marketingEmails: false,
};

const readDraft = (
  settings?: UserSettings,
): Record<PreferenceKey, boolean> => ({
  emailNotifications:
    settings?.emailNotifications ?? DEFAULTS.emailNotifications,
  budgetAlerts: settings?.budgetAlerts ?? DEFAULTS.budgetAlerts,
  transactionAlerts: settings?.transactionAlerts ?? DEFAULTS.transactionAlerts,
  marketingEmails: settings?.marketingEmails ?? DEFAULTS.marketingEmails,
});

const PREFERENCES: {
  key: PreferenceKey;
  title: string;
  description: string;
}[] = [
  {
    key: "emailNotifications",
    title: "profile.emailNotifications",
    description: "profile.emailNotificationsDesc",
  },
  {
    key: "budgetAlerts",
    title: "profile.budgetAlerts",
    description: "profile.budgetAlertsDesc",
  },
  {
    key: "transactionAlerts",
    title: "profile.transactionAlerts",
    description: "profile.transactionAlertsDesc",
  },
  {
    key: "marketingEmails",
    title: "profile.marketingEmails",
    description: "profile.marketingEmailsDesc",
  },
];

/**
 * Notification preferences, persisted on `user_settings`.
 *
 * These switches used to be local state with a fake one-second "save", so a
 * reload silently dropped every choice. They now PATCH `/user-settings` and
 * the server stores them, which is what lets the mailer honour them.
 *
 * Push is shown but not editable: there is no push channel yet (no FCM, no
 * web-push service worker), and a switch that promises delivery nothing can
 * keep would be the same defect the rest of this card just lost.
 */
export function NotificationSettings() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const queryClient = useQueryClient();
  const settings = useUserSettings();

  // The slice hydrates after the first `GET /user-settings` (and re-hydrates
  // when cross-device sync invalidates it), so follow these resolved values
  // instead of keeping a stale local copy.
  const savedEmail =
    settings?.emailNotifications ?? DEFAULTS.emailNotifications;
  const savedBudget = settings?.budgetAlerts ?? DEFAULTS.budgetAlerts;
  const savedTransactions =
    settings?.transactionAlerts ?? DEFAULTS.transactionAlerts;
  const savedMarketing = settings?.marketingEmails ?? DEFAULTS.marketingEmails;

  const saved: Record<PreferenceKey, boolean> = {
    emailNotifications: savedEmail,
    budgetAlerts: savedBudget,
    transactionAlerts: savedTransactions,
    marketingEmails: savedMarketing,
  };

  const [draft, setDraft] = useState(() => readDraft(settings));

  useEffect(() => {
    setDraft({
      emailNotifications: savedEmail,
      budgetAlerts: savedBudget,
      transactionAlerts: savedTransactions,
      marketingEmails: savedMarketing,
    });
  }, [savedEmail, savedBudget, savedTransactions, savedMarketing]);

  const { mutate, isPending } = useMutation({
    mutationFn: updateUserSettings,
    onSuccess: (data, delta) => {
      successToast(
        t("profile.settingsSavedSuccessfully"),
        3000,
        "settings-update",
      );
      queryClient.invalidateQueries({ queryKey: ["user-settings"] });
      dispatch(updateSettingsAction(data ?? delta));
    },
    onError: (error: Error) => {
      errorToast(
        error?.message ? error.message : t("profile.failedToUpdateSettings"),
        3000,
        "settings-update",
      );
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const delta: Partial<Record<PreferenceKey, boolean>> = {};
    (Object.keys(DEFAULTS) as PreferenceKey[]).forEach((key) => {
      if (draft[key] !== saved[key]) {
        delta[key] = draft[key];
      }
    });

    if (Object.keys(delta).length === 0) {
      errorToast(t("profile.noChangesDetected"), 3000, "settings-update");
      return;
    }

    mutate(delta);
  };

  return (
    <Card className="bg-card dark:bg-card dark:text-neutral">
      <CardHeader>
        <CardTitle>{t("profile.notificationPreferences")}</CardTitle>
        <CardDescription>
          {t("profile.notificationPreferencesDesc")}
        </CardDescription>
      </CardHeader>
      <form onSubmit={handleSubmit}>
        <CardContent className="space-y-6">
          {PREFERENCES.map((preference) => (
            <div key={preference.key} className="flex items-start space-x-4">
              <Switch
                id={preference.key}
                checked={draft[preference.key]}
                onChange={(checked) =>
                  setDraft((prev) => ({ ...prev, [preference.key]: checked }))
                }
              />
              <div className="space-y-1">
                <Label
                  htmlFor={preference.key}
                  className="text-base font-medium"
                >
                  {t(preference.title)}
                </Label>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {t(preference.description)}
                </p>
              </div>
            </div>
          ))}

          <div className="flex items-start space-x-4 opacity-70">
            <Switch
              id="push-notifications"
              checked={false}
              disabled
              aria-describedby="push-notifications-desc"
            />
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Label
                  htmlFor="push-notifications"
                  className="text-base font-medium"
                >
                  {t("profile.pushNotifications")}
                </Label>
                <span className="rounded-full border border-teal-400/40 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-teal-700 dark:border-teal-400/30 dark:text-teal-300">
                  {t("profile.pushComingSoon")}
                </span>
              </div>
              <p
                id="push-notifications-desc"
                className="text-sm text-slate-500 dark:text-slate-400"
              >
                {t("profile.pushNotificationsDesc")}
              </p>
            </div>
          </div>
        </CardContent>
        <CardFooter>
          <Button type="submit" disabled={isPending}>
            {isPending ? t("profile.saving") : t("profile.saveChanges")}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
