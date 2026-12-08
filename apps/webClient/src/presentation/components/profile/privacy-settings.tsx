import { useUserSettings } from "@adapters/hooks/useUserSettings";
import { updateSettingsAction } from "@adapters/slices/user-settings/settingsSlice";
import {
  exportAccountData,
  setAiConsent,
} from "@application/user/user.service";
import { AccountExportFormat } from "@domain/user/UserRepository";
import { UserSettings } from "@domain/user/userSettings";
import { errorToast, successToast } from "@presentation/utils/toast";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useDispatch } from "react-redux";
import { LegalPageLinks } from "../legal/legal-page-links";
import { Button } from "../ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../ui/card";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Select } from "../ui/select";
import { Switch } from "../ui/switch";
import { NotificationSettings } from "./notification-settings";

const isoDay = (date: Date) => date.toISOString().slice(0, 10);

const isoYearsAgo = (years: number) => {
  const date = new Date();
  date.setUTCFullYear(date.getUTCFullYear() - years);
  return isoDay(date);
};

/**
 * Same rule as the server: both ends are real calendar days and the period
 * never exceeds three years. Checking here keeps a hopeless request off the
 * network and turns it into a specific message instead of a generic failure.
 */
const rangeError = (from: string, to: string): "order" | "long" | null => {
  if (!from || !to) return "order";
  const start = new Date(`${from}T00:00:00.000Z`);
  const end = new Date(`${to}T00:00:00.000Z`);
  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime()) ||
    start.getTime() > end.getTime()
  ) {
    return "order";
  }
  const limit = new Date(start);
  limit.setUTCFullYear(limit.getUTCFullYear() + 3);
  return end.getTime() > limit.getTime() ? "long" : null;
};

const triggerDownload = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
};

/**
 * GDPR control centre: Finny's permission, a portable copy of the account and
 * the existing email preferences. The consent date is whichever the server
 * stored; the client never invents or backdates one.
 */
export function PrivacySettings() {
  const { t, i18n } = useTranslation();
  const dispatch = useDispatch();
  const queryClient = useQueryClient();
  const settings = useUserSettings();

  const tList = (key: string): string[] =>
    t(key, { returnObjects: true }) as unknown as string[];

  const granted = settings?.aiConsent === true;
  const consentDate = settings?.aiConsentAt
    ? new Date(settings.aiConsentAt)
    : null;
  const formattedConsentDate =
    consentDate && !Number.isNaN(consentDate.getTime())
      ? new Intl.DateTimeFormat(i18n.language, {
          dateStyle: "medium",
        }).format(consentDate)
      : null;

  const consentStatus = granted
    ? t("privacy.aiOn", { date: formattedConsentDate ?? "—" })
    : formattedConsentDate
    ? t("privacy.aiOff", { date: formattedConsentDate })
    : t("privacy.aiNever");

  const consentMutation = useMutation({
    mutationFn: setAiConsent,
    onSuccess: (data) => {
      dispatch(updateSettingsAction(data as UserSettings));
      queryClient.invalidateQueries({ queryKey: ["user-settings"] });
      queryClient.invalidateQueries({ queryKey: ["ai", "status"] });
      successToast(t("privacy.aiSaved"), 3000, "ai-consent");
    },
    onError: () => {
      errorToast(t("privacy.aiError"), 4000, "ai-consent");
    },
  });

  const [from, setFrom] = useState(() => isoYearsAgo(1));
  const [to, setTo] = useState(() => isoDay(new Date()));
  const [format, setFormat] = useState<AccountExportFormat>("csv");

  const exportMutation = useMutation({
    mutationFn: () =>
      exportAccountData({
        from,
        to,
        format,
        locale: i18n.language,
      }),
    onSuccess: ({ blob, filename }) => {
      triggerDownload(blob, filename);
      successToast(t("privacy.exportStarted"), 3000, "account-export");
    },
    onError: () => {
      errorToast(t("privacy.exportError"), 4000, "account-export");
    },
  });

  const handleExport = (event: React.FormEvent) => {
    event.preventDefault();
    const error = rangeError(from, to);
    if (error === "order") {
      errorToast(t("privacy.exportOrderError"), 3000, "account-export");
      return;
    }
    if (error === "long") {
      errorToast(t("privacy.exportRangeError"), 3000, "account-export");
      return;
    }
    exportMutation.mutate();
  };

  return (
    <div className="space-y-6">
      <Card className="bg-card dark:bg-card dark:text-neutral">
        <CardHeader>
          <CardTitle>{t("privacy.aiTitle")}</CardTitle>
          <CardDescription>{t("privacy.aiDescription")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-start space-x-4">
            <Switch
              id="ai-consent"
              checked={granted}
              disabled={consentMutation.isPending}
              onChange={(checked) => consentMutation.mutate(checked)}
            />
            <div className="space-y-1">
              <Label htmlFor="ai-consent" className="text-base font-medium">
                {t("privacy.aiToggle")}
              </Label>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {consentStatus}
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200/80 bg-slate-50/60 p-4 dark:border-white/10 dark:bg-white/[0.03]">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
              {t("privacy.aiDataTitle")}
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-400">
              {tList("privacy.aiDataList").map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          </div>

          <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {t("privacy.aiWithdrawNote")}
          </p>
        </CardContent>
      </Card>

      <Card className="bg-card dark:bg-card dark:text-neutral">
        <CardHeader>
          <CardTitle>{t("privacy.exportTitle")}</CardTitle>
          <CardDescription>{t("privacy.exportDescription")}</CardDescription>
        </CardHeader>
        <form onSubmit={handleExport}>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="export-from">{t("privacy.exportFrom")}</Label>
                <Input
                  id="export-from"
                  type="date"
                  value={from}
                  max={to}
                  onChange={(event) => setFrom(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="export-to">{t("privacy.exportTo")}</Label>
                <Input
                  id="export-to"
                  type="date"
                  value={to}
                  min={from}
                  max={isoDay(new Date())}
                  onChange={(event) => setTo(event.target.value)}
                />
              </div>
            </div>

            <Select
              label={t("privacy.exportFormat")}
              name="Export format"
              value={format}
              onChange={(value) => setFormat(value as AccountExportFormat)}
              options={[
                { value: "csv", label: t("privacy.exportCsv") },
                { value: "pdf", label: t("privacy.exportPdf") },
                { value: "excel", label: t("privacy.exportExcel") },
              ]}
            />

            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {t("privacy.exportHint")}
            </p>
          </CardContent>
          <CardContent className="pt-0">
            <Button type="submit" disabled={exportMutation.isPending}>
              {exportMutation.isPending
                ? t("privacy.exporting")
                : t("privacy.exportButton")}
            </Button>
          </CardContent>
        </form>
      </Card>

      <Card className="bg-card dark:bg-card dark:text-neutral">
        <CardHeader>
          <CardTitle>{t("privacy.legalTitle")}</CardTitle>
          <CardDescription>{t("privacy.legalDescription")}</CardDescription>
        </CardHeader>
        <CardContent>
          <LegalPageLinks />
        </CardContent>
      </Card>

      <NotificationSettings />
    </div>
  );
}
