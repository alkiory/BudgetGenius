import { useFamilyLiveUpdates, useFetchFamily } from "@adapters/query/family";
import { FamilyGate } from "@presentation/components/family/family-gate";
import { FamilyPanel } from "@presentation/components/family/family-panel";
import { Card } from "@presentation/components/ui/card";
import { PageHeader } from "@presentation/components/ui/page-header";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";

export default function FamilyPage() {
  const { t } = useTranslation();
  const { data: family, isLoading } = useFetchFamily();
  const [searchParams] = useSearchParams();
  // Carried here by `/join/<code>` and by the login form when the visitor
  // arrived from a QR or a shared link.
  const inviteCode = (searchParams.get("invite") ?? "").trim().toUpperCase();

  useFamilyLiveUpdates();

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("family.title")}
        description={t("family.description")}
      />

      {isLoading ? (
        <Card className="p-6">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t("common.loading")}
          </p>
        </Card>
      ) : family ? (
        <FamilyPanel family={family} />
      ) : (
        <FamilyGate initialCode={inviteCode} />
      )}
    </div>
  );
}
