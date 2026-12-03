import { useFamilyLiveUpdates, useFetchFamily } from "@adapters/query/family";
import FamilyLoading from "@presentation/components/family/family-loading";
import { FamilyGate } from "@presentation/components/family/family-gate";
import { PageHeader } from "@presentation/components/ui/page-header";
import { lazy, Suspense } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";

// The panel pulls in the QR encoder and the family image helpers. Neither is
// needed until the caller belongs to a family, so the chunk loads on demand.
const FamilyPanel = lazy(() =>
  import("@presentation/components/family/family-panel").then((module) => ({
    default: module.FamilyPanel,
  })),
);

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
        <FamilyLoading />
      ) : family ? (
        <Suspense fallback={<FamilyLoading />}>
          <FamilyPanel family={family} />
        </Suspense>
      ) : (
        <FamilyGate initialCode={inviteCode} />
      )}
    </div>
  );
}
