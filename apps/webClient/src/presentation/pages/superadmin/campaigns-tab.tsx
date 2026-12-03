import {
  EmailCampaignRow,
  EmailCampaignStatus,
} from "@adapters/http/superadmin.repository";
import {
  useCreateEmailCampaign,
  useDeleteEmailCampaign,
  useEmailCampaigns,
  useSendEmailCampaign,
} from "@adapters/query/superadmin";
import Loader from "@presentation/components/loader";
import { Send, Trash2 } from "@presentation/components/ui/animated-icons";
import { Button } from "@presentation/components/ui/button";
import { Input } from "@presentation/components/ui/input";
import { Label } from "@presentation/components/ui/label";
import { useState, type FormEvent } from "react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { formSelectClass, panel, useMutationError } from "./shared";

const STATUS_STYLES: Record<EmailCampaignStatus, string> = {
  draft: "bg-slate-100 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300",
  scheduled:
    "bg-amber-500/10 text-amber-600 dark:bg-amber-400/10 dark:text-amber-300",
  sending: "bg-sky-500/10 text-sky-600 dark:bg-sky-400/10 dark:text-sky-300",
  sent: "bg-emerald-500/10 text-emerald-600 dark:bg-emerald-400/10 dark:text-emerald-300",
};

function CampaignRowItem({ campaign }: { campaign: EmailCampaignRow }) {
  const { t } = useTranslation();
  const send = useSendEmailCampaign();
  const remove = useDeleteEmailCampaign();
  const onError = useMutationError();
  const [confirming, setConfirming] = useState(false);

  const locked = campaign.status === "sent" || campaign.status === "sending";

  return (
    <div className="flex flex-wrap items-start gap-3 border-t border-slate-200/70 py-3 first:border-t-0 dark:border-white/[0.06]">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-slate-900 dark:text-white">
            {campaign.subject}
          </span>
          <span
            className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
              STATUS_STYLES[campaign.status]
            }`}
          >
            {t(`superadmin.campaigns.status.${campaign.status}`)}
          </span>
        </div>
        <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
          {campaign.body}
        </p>
        {campaign.status === "scheduled" && campaign.scheduledAt && (
          <p className="mt-1 text-[10px] font-medium text-amber-600 dark:text-amber-400">
            {t("superadmin.campaigns.scheduledFor", {
              date: new Date(campaign.scheduledAt).toLocaleString(),
            })}
          </p>
        )}
        {campaign.status === "sent" && (
          <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
            {t("superadmin.campaigns.delivered", {
              count: campaign.recipients,
            })}
            {campaign.failures > 0 &&
              ` · ${t("superadmin.campaigns.failed", {
                count: campaign.failures,
              })}`}
            {campaign.sentAt &&
              ` · ${new Date(campaign.sentAt).toLocaleString()}`}
          </p>
        )}
      </div>

      <div className="flex items-center gap-2">
        {!locked &&
          (confirming ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={send.isPending}
                onClick={() =>
                  send.mutate(campaign.id, {
                    onSuccess: (sent) => {
                      setConfirming(false);
                      toast.success(
                        t("superadmin.campaigns.sent", {
                          count: sent.recipients,
                        }),
                      );
                    },
                    onError: (error) => {
                      setConfirming(false);
                      onError(error);
                    },
                  })
                }
              >
                {t("superadmin.campaigns.confirmSend")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setConfirming(false)}
              >
                {t("common.cancel")}
              </Button>
            </>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setConfirming(true)}
            >
              <Send className="mr-1.5 h-3.5 w-3.5" />
              {t("superadmin.campaigns.sendNow")}
            </Button>
          ))}
        <button
          type="button"
          onClick={() => remove.mutate(campaign.id, { onError })}
          disabled={locked || remove.isPending}
          title={
            locked ? t("superadmin.campaigns.lockedHint") : t("common.delete")
          }
          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-rose-500/10 hover:text-rose-500 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-400"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export function CampaignsTab() {
  const { t } = useTranslation();
  const { data, isLoading } = useEmailCampaigns();
  const create = useCreateEmailCampaign();
  const onError = useMutationError();
  const [form, setForm] = useState({
    subject: "",
    body: "",
    scheduledAt: "",
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate(
      {
        subject: form.subject.trim(),
        body: form.body.trim(),
        // No date = draft that waits for the send button. With a date the
        // dispatcher claims it once that moment passes.
        scheduledAt: form.scheduledAt
          ? new Date(form.scheduledAt).toISOString()
          : undefined,
      },
      {
        onSuccess: (campaign) => {
          setForm({ subject: "", body: "", scheduledAt: "" });
          toast.success(
            campaign.status === "scheduled"
              ? t("superadmin.campaigns.scheduledToast")
              : t("superadmin.campaigns.created"),
          );
        },
        onError,
      },
    );
  };

  return (
    <div className="space-y-6">
      <form onSubmit={submit} className={`${panel} space-y-3`}>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          {t("superadmin.campaigns.add")}
        </h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="campaign-subject">
              {t("superadmin.campaigns.subject")}
            </Label>
            <Input
              id="campaign-subject"
              value={form.subject}
              onChange={(event) =>
                setForm({ ...form, subject: event.target.value })
              }
              maxLength={140}
              required
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="campaign-body">
              {t("superadmin.campaigns.body")}
            </Label>
            <textarea
              id="campaign-body"
              value={form.body}
              onChange={(event) =>
                setForm({ ...form, body: event.target.value })
              }
              rows={5}
              maxLength={20000}
              required
              className={`${formSelectClass} h-auto py-2`}
            />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t("superadmin.campaigns.bodyHint")}
            </p>
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="campaign-schedule">
              {t("superadmin.campaigns.schedule")}
            </Label>
            <Input
              id="campaign-schedule"
              type="datetime-local"
              value={form.scheduledAt}
              onChange={(event) =>
                setForm({ ...form, scheduledAt: event.target.value })
              }
            />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t("superadmin.campaigns.scheduleHint")}
            </p>
          </div>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t("superadmin.campaigns.audienceHint")}
        </p>
        <Button type="submit" disabled={create.isPending}>
          <Send className="mr-1.5 h-4 w-4" />
          {t("common.create")}
        </Button>
      </form>

      <div className={panel}>
        {isLoading ? (
          <Loader />
        ) : !data?.length ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t("superadmin.campaigns.empty")}
          </p>
        ) : (
          data.map((campaign) => (
            <CampaignRowItem key={campaign.id} campaign={campaign} />
          ))
        )}
      </div>
    </div>
  );
}
