import { useFetchFamily } from "@adapters/query/family";
import { FamilyGate } from "@presentation/components/family/family-gate";
import { FamilyPanel } from "@presentation/components/family/family-panel";
import { Card } from "@presentation/components/ui/card";
import { PageHeader } from "@presentation/components/ui/page-header";
import { useTranslation } from "react-i18next";

export default function FamilyPage() {
  const { t } = useTranslation();
  const { data: family, isLoading } = useFetchFamily();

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
        <FamilyGate />
      )}
    </div>
  );
}
