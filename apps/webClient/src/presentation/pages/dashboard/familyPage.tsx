import { useFamilyLiveUpdates, useFetchFamily } from "@adapters/query/family";
import { useGetSettings } from "@adapters/query/userQuery";
import { FamilyCurrencyNotice } from "@presentation/components/family/family-currency-notice";
import { FamilyGate } from "@presentation/components/family/family-gate";
import FamilyLoading from "@presentation/components/family/family-loading";
import { PageHeader } from "@presentation/components/ui/page-header";
import { useMarkFeatureSeen } from "@presentation/utils/featureSeen";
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
  useMarkFeatureSeen("family");
  const { data: family, isLoading } = useFetchFamily();
  const { data: settings } = useGetSettings();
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
        featureKey="family"
      />

      {family &&
      family.ownerCurrency &&
      settings?.currency &&
      family.ownerCurrency !== settings.currency ? (
        <FamilyCurrencyNotice
          key={`${family.id}:${family.ownerCurrency}:${settings.currency}`}
          familyId={family.id}
          familyName={family.name}
          ownerCurrency={family.ownerCurrency}
          callerCurrency={settings.currency}
        />
      ) : null}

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
