import { useLocale } from "@adapters/hooks/useLocale";
import {
  useCreateFamilyInvite,
  useLeaveFamily,
  useRemoveFamilyMember,
  useUpdateMySharing,
  useUploadFamilyImage,
} from "@adapters/query/family";
import { RootState } from "@adapters/store/rootStore";
import type {
  Family,
  FamilyInvite,
  FamilyMember,
} from "@domain/family/family.entity";
import { ConfirmModal } from "@presentation/components/modal/confirm-modal";
import {
  KeyRound,
  LogOut,
  Check,
  Trash2,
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
  MAX_IMAGE_BYTES,
  toSquareJpegDataUrl,
} from "@presentation/utils/image-data-url";
import { errorToast, successToast } from "@presentation/utils/toast";
import QRCode from "qrcode";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import { FamilyPhoto, initialsOf } from "./family-photo";
import { resolveMediaUrl } from "@infrastructure/media-url";
import { PUBLIC_SITE_URL } from "@infrastructure/brand";

type PendingConfirmation =
  | { kind: "remove"; member: FamilyMember }
  | { kind: "leave" };

/** One member row: who they are, their role, and what they publish. */
function MemberRow({
  member,
  isOwner,
  isCaller,
  onRemove,
  removing,
}: {
  member: FamilyMember;
  isOwner: boolean;
  isCaller: boolean;
  onRemove?: () => void;
  removing?: boolean;
}) {
  const { t } = useTranslation();

  const shared = [
    member.sharing.transactions ? t("family.sharesTransactions") : null,
    member.sharing.budgets ? t("family.sharesBudgets") : null,
  ].filter((label): label is string => Boolean(label));

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200/80 p-3 dark:border-white/[0.07]">
      <div className="flex min-w-0 items-center gap-3">
        {member.imageUrl ? (
          <img
            src={resolveMediaUrl(member.imageUrl)}
            alt={member.name}
            className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-slate-200 dark:ring-white/10"
          />
        ) : (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-500/15 text-sm font-semibold text-teal-700 ring-1 ring-inset ring-teal-500/25 dark:bg-teal-400/10 dark:text-teal-300">
            {initialsOf(member.name)}
          </div>
        )}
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

      <div className="flex flex-wrap items-center gap-2">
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
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            disabled={removing}
            aria-label={t("family.removeMember", { name: member.name })}
            title={t("family.removeMember", { name: member.name })}
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-rose-500/10 hover:text-rose-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 disabled:cursor-not-allowed disabled:opacity-50 dark:text-slate-500 dark:hover:text-rose-400"
          >
            <Trash2 className="h-4 w-4" />
          </button>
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
  const [copiedLink, setCopiedLink] = useState(false);
  const [qr, setQr] = useState<string | null>(null);

  // The same link the QR encodes: opening it on the other device (or on a
  // device without a camera app that reads QR) lands on `/join/<code>`.
  // In production (and inside the APK, where the WebView origin is
  // `https://localhost`) the link must point at the public site, not at
  // the device's own origin, so it reaches the recipient's app/browser.
  const inviteOrigin = import.meta.env.DEV
    ? window.location.origin
    : PUBLIC_SITE_URL;
  const inviteUrl = invite ? `${inviteOrigin}/join/${invite.code}` : "";

  const generate = () => {
    createInvite.mutate(undefined, {
      onSuccess: (data) => {
        setInvite(data);
        setCopied(false);
        setCopiedLink(false);
        setQr(null);
        void QRCode.toDataURL(`${inviteOrigin}/join/${data.code}`, {
          width: 240,
          margin: 1,
          color: { dark: "#0f172a", light: "#ffffff" },
        })
          .then(setQr)
          .catch(() => setQr(null));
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

  const copyLink = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedLink(true);
      successToast(t("family.linkCopied"), 2000, "family-link");
    } catch {
      errorToast(t("family.linkError"), 3000, "family-link");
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
            <div className="flex flex-wrap items-start gap-4">
              {qr && (
                <img
                  src={qr}
                  alt={t("family.inviteQrAlt")}
                  width={128}
                  height={128}
                  className="h-32 w-32 rounded-lg bg-white p-1 ring-1 ring-slate-200 dark:ring-white/10"
                />
              )}
              <div className="min-w-0 flex-1 space-y-2">
                <code className="block w-fit rounded-md bg-slate-100 px-3 py-2 font-mono text-base font-semibold tracking-[0.2em] dark:bg-white/[0.06]">
                  {invite.code}
                </code>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void copy()}
                  >
                    {copied && <Check className="mr-1 h-4 w-4" />}
                    {copied ? t("family.copied") : t("family.copy")}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void copyLink()}
                  >
                    {copiedLink && <Check className="mr-1 h-4 w-4" />}
                    {copiedLink ? t("family.linkCopied") : t("family.copyLink")}
                  </Button>
                </div>
                <p className="break-all text-xs text-slate-500 dark:text-slate-400">
                  {inviteUrl}
                </p>
              </div>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t("family.inviteScan")}
            </p>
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
  const removeMember = useRemoveFamilyMember();
  const uploadPhoto = useUploadFamilyImage();
  const [pendingConfirmation, setPendingConfirmation] =
    useState<PendingConfirmation | null>(null);

  // Only the owner's panel shows the picker; the API refuses the rest.
  const handlePhotoChange = async (file: File) => {
    if (!file.type.startsWith("image/") || file.size > MAX_IMAGE_BYTES) {
      errorToast(t("family.photoError"), 3000, "family-photo");
      throw new Error("Unsupported family photo");
    }

    try {
      const dataUrl = await toSquareJpegDataUrl(file);
      await uploadPhoto.mutateAsync(dataUrl);
      successToast(t("family.photoUpdated"), 3000, "family-photo");
    } catch (error) {
      errorToast(t("family.photoError"), 3000, "family-photo");
      // Rethrown so the photo resets its optimistic preview.
      throw error;
    }
  };

  const handleRemove = (member: FamilyMember) => {
    setPendingConfirmation({ kind: "remove", member });
  };

  const handleLeave = () => {
    setPendingConfirmation({ kind: "leave" });
  };

  const handleConfirm = () => {
    if (!pendingConfirmation) return;
    if (pendingConfirmation.kind === "remove") {
      removeMember.mutate(pendingConfirmation.member.userId, {
        onSuccess: () => {
          successToast(
            t("family.memberRemoved", {
              name: pendingConfirmation.member.name,
            }),
            3000,
            "family-remove",
          );
          setPendingConfirmation(null);
        },
        onError: () =>
          errorToast(t("family.removeError"), 3000, "family-remove"),
      });
      return;
    }
    leaveFamily.mutate(undefined, {
      onSuccess: () => {
        successToast(t("family.left"), 3000, "family-leave");
        setPendingConfirmation(null);
      },
      onError: () => errorToast(t("family.error"), 3000, "family-leave"),
    });
  };

  const confirmation =
    pendingConfirmation?.kind === "remove"
      ? {
          title: t("family.removeTitle"),
          description: t("family.removeConfirm", {
            name: pendingConfirmation.member.name,
          }),
          confirmLabel: t("family.removeMemberAction"),
        }
      : pendingConfirmation?.kind === "leave"
      ? {
          title: t("family.leaveTitle"),
          description: t("family.leaveDescription"),
          confirmLabel: t("family.leave"),
        }
      : null;

  const isConfirmPending =
    pendingConfirmation?.kind === "remove"
      ? removeMember.isPending
      : leaveFamily.isPending;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-4">
            <FamilyPhoto
              imageUrl={family.imageUrl}
              name={family.name}
              label={
                family.role === "owner"
                  ? t("family.changePhoto")
                  : t("family.groupPhoto")
              }
              onImageChange={
                family.role === "owner" ? handlePhotoChange : undefined
              }
            />
            <div className="min-w-0">
              <CardTitle className="truncate text-lg">{family.name}</CardTitle>
              <CardDescription>
                {t("family.seats", {
                  count: family.members.length,
                  total: family.members.length + family.seatsLeft,
                })}
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {family.members.map((member) => (
            <MemberRow
              key={member.userId}
              member={member}
              isOwner={member.userId === family.ownerId}
              isCaller={member.userId === currentUser?.id}
              onRemove={
                family.role === "owner" && member.userId !== currentUser?.id
                  ? () => handleRemove(member)
                  : undefined
              }
              removing={removeMember.isPending}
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

      <ConfirmModal
        isOpen={confirmation !== null}
        onClose={() => setPendingConfirmation(null)}
        title={confirmation?.title ?? ""}
        description={confirmation?.description}
        cancelLabel={t("common.cancel")}
        confirmLabel={confirmation?.confirmLabel ?? ""}
        isPending={isConfirmPending}
        onConfirm={handleConfirm}
      />
    </div>
  );
}
