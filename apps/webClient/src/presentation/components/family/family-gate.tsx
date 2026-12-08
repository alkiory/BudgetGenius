import { useCreateFamily, useJoinFamily } from "@adapters/query/family";
import { Button } from "@presentation/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@presentation/components/ui/card";
import { Input } from "@presentation/components/ui/input";
import { Label } from "@presentation/components/ui/label";
import { Switch } from "@presentation/components/ui/switch";
import { errorToast, successToast } from "@presentation/utils/toast";
import { useState } from "react";
import { useTranslation } from "react-i18next";

/**
 * What an account sees before joining a family: it can create one (and become
 * its owner) or enter with the code somebody already inside gave it. Nobody
 * shares anything by default; the two switches on the join form are the only
 * thing that publishes numbers, and they can be changed later.
 */
export function FamilyGate({ initialCode = "" }: { initialCode?: string }) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  // A QR or a shared link arrives with the code already in the URL.
  const [code, setCode] = useState(initialCode.toUpperCase());
  const [sharing, setSharing] = useState({
    transactions: false,
    budgets: false,
  });

  const createFamily = useCreateFamily();
  const joinFamily = useJoinFamily();

  const handleCreate = (event: React.FormEvent) => {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;
    createFamily.mutate(cleanName, {
      onSuccess: () => successToast(t("family.created"), 3000, "family-create"),
      onError: () => errorToast(t("family.error"), 3000, "family-create"),
    });
  };

  const handleJoin = (event: React.FormEvent) => {
    event.preventDefault();
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) return;
    joinFamily.mutate(
      { code: cleanCode, sharing },
      {
        onSuccess: () => successToast(t("family.joined"), 3000, "family-join"),
        onError: () => errorToast(t("family.error"), 3000, "family-join"),
      },
    );
  };

  return (
    <div className="space-y-6">
      <p className="max-w-[65ch] text-sm text-slate-600 dark:text-slate-300">
        {t("family.intro")}
      </p>

      {initialCode && (
        <p className="rounded-lg border border-teal-500/30 bg-teal-500/10 px-3 py-2 text-sm text-teal-800 dark:text-teal-200">
          {t("family.joinFromLink")}
        </p>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">{t("family.createTitle")}</CardTitle>
            <CardDescription>{t("family.createDescription")}</CardDescription>
          </CardHeader>
          <form onSubmit={handleCreate}>
            <CardContent className="space-y-2">
              <Label htmlFor="family-name">{t("family.nameLabel")}</Label>
              <Input
                id="family-name"
                value={name}
                maxLength={60}
                onChange={(event) => setName(event.target.value)}
                placeholder={t("family.namePlaceholder")}
                autoComplete="off"
              />
            </CardContent>
            <CardFooter>
              <Button
                type="submit"
                disabled={!name.trim() || createFamily.isPending}
              >
                {createFamily.isPending
                  ? t("family.creating")
                  : t("family.create")}
              </Button>
            </CardFooter>
          </form>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">{t("family.joinTitle")}</CardTitle>
            <CardDescription>{t("family.joinDescription")}</CardDescription>
          </CardHeader>
          <form onSubmit={handleJoin}>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="family-code">{t("family.codeLabel")}</Label>
                <Input
                  id="family-code"
                  value={code}
                  maxLength={10}
                  onChange={(event) =>
                    setCode(event.target.value.toUpperCase())
                  }
                  placeholder="ABCD234567"
                  autoComplete="off"
                  spellCheck={false}
                  className="font-mono tracking-[0.2em] uppercase"
                />
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t("family.shareOnJoin")}
              </p>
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
                  checked={sharing.transactions}
                  aria-label={t("family.shareTransactionsLabel")}
                  onChange={(value) =>
                    setSharing((previous) => ({
                      ...previous,
                      transactions: value,
                    }))
                  }
                />
              </div>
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
                  checked={sharing.budgets}
                  aria-label={t("family.shareBudgetsLabel")}
                  onChange={(value) =>
                    setSharing((previous) => ({ ...previous, budgets: value }))
                  }
                />
              </div>
            </CardContent>
            <CardFooter>
              <Button
                type="submit"
                disabled={!code.trim() || joinFamily.isPending}
              >
                {joinFamily.isPending ? t("family.joining") : t("family.join")}
              </Button>
            </CardFooter>
          </form>
        </Card>
      </div>
    </div>
  );
}
