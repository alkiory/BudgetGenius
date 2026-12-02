import { useLocale } from "@adapters/hooks/useLocale";
import {
  useCreateFamilyInvite,
  useLeaveFamily,
  useUpdateMySharing,
} from "@adapters/query/family";
import { RootState } from "@adapters/store/rootStore";
import type {
  Family,
  FamilyInvite,
  FamilyMember,
} from "@domain/family/family.entity";
import {
  KeyRound,
  LogOut,
  Check,
} from "@presentation/components/ui/animated-icons";
import { Button } from "@presentation/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@presentation/components/ui/card";
import { Separator } from "@presentation/components/ui/separator";
import { Switch } from "@presentation/components/ui/switch";
import {
  confirmToast,
  errorToast,
  successToast,
} from "@presentation/utils/toast";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";

const initials = (name: string): string =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

/** One member row: who they are, their role, and what they publish. */
function MemberRow({
  member,
  isOwner,
  isCaller,
}: {
  member: FamilyMember;
  isOwner: boolean;
  isCaller: boolean;
}) {
  const { t } = useTranslation();

  const shared = [
    member.sharing.transactions ? t("family.sharesTransactions") : null,
    member.sharing.budgets ? t("family.sharesBudgets") : null,
  ].filter((label): label is string => Boolean(label));

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200/80 p-3 dark:border-white/[0.07]">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-500/15 text-sm font-semibold text-teal-700 ring-1 ring-inset ring-teal-500/25 dark:bg-teal-400/10 dark:text-teal-300">
          {initials(member.name)}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">
            {member.name}
            {isCaller && (
              <span className="ml-2 rounded-full border border-teal-500/30 bg-teal-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
                {t("family.you")}
              </span>
            )}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isOwner ? t("family.owner") : t("family.member")}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1">
        {shared.length > 0 ? (
          shared.map((label) => (
            <span
              key={label}
              className="rounded-full border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600 dark:border-white/[0.09] dark:text-slate-300"
            >
              {label}
            </span>
          ))
        ) : (
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {t("family.notSharing")}
          </span>
        )}
      </div>
    </div>
  );
}

/** The caller's own two switches. Only their row ever changes. */
function SharingCard({ family }: { family: Family }) {
  const { t } = useTranslation();
  const currentUser = useSelector((state: RootState) => state.auth.user);
  const updateSharing = useUpdateMySharing();

  const own = family.members.find(
    (member) => member.userId === currentUser?.id,
  );

  const save = (change: { transactions?: boolean; budgets?: boolean }) => {
    updateSharing.mutate(change, {
      onSuccess: () =>
        successToast(t("family.sharingSaved"), 2000, "family-sharing"),
      onError: () => errorToast(t("family.error"), 3000, "family-sharing"),
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{t("family.sharingTitle")}</CardTitle>
        <CardDescription>{t("family.sharingDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium">
              {t("family.shareTransactionsLabel")}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t("family.shareTransactionsHint")}
            </p>
          </div>
          <Switch
            checked={Boolean(own?.sharing.transactions)}
            aria-label={t("family.shareTransactionsLabel")}
            disabled={!own || updateSharing.isPending}
            onChange={(value) => save({ transactions: value })}
          />
        </div>
        <Separator />
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium">
              {t("family.shareBudgetsLabel")}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t("family.shareBudgetsHint")}
            </p>
          </div>
          <Switch
            checked={Boolean(own?.sharing.budgets)}
            aria-label={t("family.shareBudgetsLabel")}
            disabled={!own || updateSharing.isPending}
            onChange={(value) => save({ budgets: value })}
          />
        </div>
      </CardContent>
    </Card>
  );
}

/** One-use invite, valid for a week, refused by the API when the family is full. */
function InviteCard({ family }: { family: Family }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const createInvite = useCreateFamilyInvite();
  const [invite, setInvite] = useState<FamilyInvite | null>(null);
  const [copied, setCopied] = useState(false);

  const generate = () => {
    createInvite.mutate(undefined, {
      onSuccess: (data) => {
        setInvite(data);
        setCopied(false);
      },
      onError: () => errorToast(t("family.error"), 3000, "family-invite"),
    });
  };

  const copy = async () => {
    if (!invite) return;
    try {
      await navigator.clipboard.writeText(invite.code);
      setCopied(true);
      successToast(t("family.copied"), 2000, "family-copy");
    } catch {
      errorToast(t("family.copyError"), 3000, "family-copy");
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <KeyRound className="h-5 w-5 text-teal-600 dark:text-teal-300" />
          {t("family.inviteTitle")}
        </CardTitle>
        <CardDescription>{t("family.inviteDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {family.seatsLeft === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t("family.noSeats")}
          </p>
        ) : invite ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <code className="rounded-md bg-slate-100 px-3 py-2 font-mono text-base font-semibold tracking-[0.2em] dark:bg-white/[0.06]">
                {invite.code}
              </code>
              <Button variant="outline" size="sm" onClick={() => void copy()}>
                {copied && <Check className="mr-1 h-4 w-4" />}
                {copied ? t("family.copied") : t("family.copy")}
              </Button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t("family.inviteExpires", {
                date: new Date(invite.expiresAt).toLocaleDateString(locale),
              })}
            </p>
          </>
        ) : (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t("family.inviteHint")}
          </p>
        )}
      </CardContent>
      <CardFooter>
        <Button
          variant="outline"
          onClick={generate}
          disabled={family.seatsLeft === 0 || createInvite.isPending}
        >
          {createInvite.isPending
            ? t("family.inviteCreating")
            : t("family.invite")}
        </Button>
      </CardFooter>
    </Card>
  );
}

/** The family as it stands once the caller belongs to one. */
export function FamilyPanel({ family }: { family: Family }) {
  const { t } = useTranslation();
  const currentUser = useSelector((state: RootState) => state.auth.user);
  const leaveFamily = useLeaveFamily();

  const handleLeave = () => {
    confirmToast(t("family.leaveConfirm"), {
      labelCancel: t("common.cancel"),
      labelConfirm: t("family.leave"),
      onConfirm: () =>
        leaveFamily.mutate(undefined, {
          onSuccess: () => successToast(t("family.left"), 3000, "family-leave"),
          onError: () => errorToast(t("family.error"), 3000, "family-leave"),
        }),
    });
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{family.name}</CardTitle>
          <CardDescription>
            {t("family.seats", {
              count: family.members.length,
              total: family.members.length + family.seatsLeft,
            })}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {family.members.map((member) => (
            <MemberRow
              key={member.userId}
              member={member}
              isOwner={member.userId === family.ownerId}
              isCaller={member.userId === currentUser?.id}
            />
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <SharingCard family={family} />
        <InviteCard family={family} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <LogOut className="h-5 w-5 text-rose-500" />
            {t("family.leaveTitle")}
          </CardTitle>
          <CardDescription>{t("family.leaveDescription")}</CardDescription>
        </CardHeader>
        <CardFooter>
          <Button
            variant="destructive"
            onClick={handleLeave}
            disabled={leaveFamily.isPending}
          >
            {t("family.leave")}
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
