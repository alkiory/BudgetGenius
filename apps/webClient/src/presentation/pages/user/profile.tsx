import { RootState } from "@adapters/store/rootStore";
import { AccountSettings } from "@presentation/components/profile/account-settings";
import { EmailDeliveryNotice } from "@presentation/components/profile/email-delivery-notice";
import { NotificationSettings } from "@presentation/components/profile/notification-settings";
import { PersonalInfoForm } from "@presentation/components/profile/personal-info-form";
import { PrivacySettings } from "@presentation/components/profile/privacy-settings";
import { SecuritySettings } from "@presentation/components/profile/security-settings";
import { PageHeader } from "@presentation/components/ui/page-header";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "@presentation/components/ui/tabs";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import { useSearchParams } from "react-router";
import ProfileLoading from "./loading-profile";

const DEFAULT_TAB = "personal-info";

export default function Profile() {
  const { t } = useTranslation();
  const user = useSelector((state: RootState) => state.auth.user);
  const [searchParams, setSearchParams] = useSearchParams();

  // `?tab=privacy` is what Finny's consent banner links to, so the open tab
  // lives in the URL: a link can land on the right card, and a reload keeps
  // it. Unknown values fall back to the default tab.
  const requestedTab = searchParams.get("tab");
  const activeTab = requestedTab || DEFAULT_TAB;

  const handleTabChange = (value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value === DEFAULT_TAB) next.delete("tab");
    else next.set("tab", value);
    setSearchParams(next, { replace: true });
  };

  if (!user) {
    return <ProfileLoading />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("profile.title")}
        description={t("profile.description")}
      />

      <EmailDeliveryNotice />

      <Tabs
        defaultValue={DEFAULT_TAB}
        value={activeTab}
        onValueChange={handleTabChange}
        className="space-y-4"
      >
        <TabsList className="w-full lg:w-auto">
          <TabsTrigger value="personal-info">
            {t("profile.personalInfo")}
          </TabsTrigger>
          <TabsTrigger value="security">{t("profile.security")}</TabsTrigger>
          <TabsTrigger value="notifications">
            {t("profile.notifications")}
          </TabsTrigger>
          <TabsTrigger value="privacy">{t("profile.privacy")}</TabsTrigger>
          <TabsTrigger value="account">{t("profile.account")}</TabsTrigger>
        </TabsList>

        <TabsContent value="personal-info" className="space-y-4">
          <PersonalInfoForm />
        </TabsContent>

        <TabsContent value="security" className="space-y-4">
          <SecuritySettings />
        </TabsContent>

        <TabsContent value="notifications" className="space-y-4">
          <NotificationSettings />
        </TabsContent>

        <TabsContent value="privacy" className="space-y-4">
          <PrivacySettings />
        </TabsContent>

        <TabsContent value="account" className="space-y-4">
          <AccountSettings />
        </TabsContent>
      </Tabs>
    </div>
  );
}
