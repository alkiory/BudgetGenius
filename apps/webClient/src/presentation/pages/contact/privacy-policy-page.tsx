import { RoutePaths } from "@presentation/utils/routes";
import { LegalPageLinks } from "@presentation/components/legal/legal-page-links";
import { ArrowLeft } from "@presentation/components/ui/animated-icons";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

/**
 * One entry per policy section. Keeping the shape in a list (instead of a
 * hand-written `<h2><p><ul>` per section) makes the document and both
 * catalogues easy to compare: every titled key has its body, intro, list or
 * closing counterpart.
 */
type LegalSection = {
  title: string;
  body?: string;
  intro?: string;
  list?: string;
  closing?: string;
};

const SECTIONS: LegalSection[] = [
  {
    title: "contact.privacyController",
    body: "contact.privacyControllerBody",
  },
  {
    title: "contact.privacyInfoCollect",
    intro: "contact.privacyInfoCollectIntro",
    list: "contact.privacyInfoCollectList",
  },
  {
    title: "contact.privacyHowWeUse",
    intro: "contact.privacyHowWeUseIntro",
    list: "contact.privacyHowWeUseList",
  },
  {
    title: "contact.privacyAI",
    intro: "contact.privacyAIIntro",
    list: "contact.privacyAIList",
    closing: "contact.privacyAIClosing",
  },
  {
    title: "contact.privacyEmails",
    intro: "contact.privacyEmailsIntro",
    list: "contact.privacyEmailsList",
    closing: "contact.privacyEmailsClosing",
  },
  {
    title: "contact.privacyRecipients",
    intro: "contact.privacyRecipientsIntro",
    list: "contact.privacyRecipientsList",
  },
  {
    title: "contact.privacyDataSecurity",
    body: "contact.privacyDataSecurityBody",
  },
  {
    title: "contact.privacyDataRetention",
    intro: "contact.privacyDataRetentionIntro",
    list: "contact.privacyDataRetentionList",
  },
  {
    title: "contact.privacyYourRights",
    intro: "contact.privacyYourRightsIntro",
    list: "contact.privacyYourRightsList",
    closing: "contact.privacyYourRightsClosing",
  },
  {
    title: "contact.privacyCookies",
    body: "contact.privacyCookiesBody",
  },
  {
    title: "contact.privacyChanges",
    body: "contact.privacyChangesBody",
  },
];

export default function PrivacyPolicyPage() {
  const { t } = useTranslation();

  // `returnObjects` lists are typed by i18next as `$SpecialObject`, not as
  // `string[]`. One helper keeps the cast in a single place instead of at
  // every `<ul>` in the page.
  const tList = (key: string): string[] =>
    t(key, { returnObjects: true }) as unknown as string[];

  return (
    <div className="container mx-auto px-4 py-12 text-primary dark:text-neutral">
      <div className="mb-8 flex items-center justify-between">
        <Link
          to={RoutePaths.Home}
          className="flex items-center gap-2 text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{t("contact.backToHome")}</span>
        </Link>
      </div>

      <div className="space-y-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            {t("contact.privacyPolicy")}
          </h1>
          <p className="mt-2 text-slate-500 dark:text-slate-400">
            {t("contact.lastUpdated")}
          </p>
          <LegalPageLinks />
        </div>

        <div className="prose gap-5 dark:prose-invert prose-headings:font-semibold prose-headings:tracking-tight prose-lead:text-slate-500 dark:prose-lead:text-slate-400 prose-a:text-teal-600 dark:prose-a:text-teal-400">
          <p className="lead">{t("contact.privacyPolicyLead")}</p>

          {SECTIONS.map((section) => (
            <section key={section.title} className="space-y-3">
              <h2 className="mt-8 text-xl font-semibold">{t(section.title)}</h2>
              {section.body && <p>{t(section.body)}</p>}
              {section.intro && <p>{t(section.intro)}</p>}
              {section.list && (
                <ul className="list-disc pl-6">
                  {tList(section.list).map((item: string, i: number) => (
                    <li key={i} className="mb-2">
                      {item}
                    </li>
                  ))}
                </ul>
              )}
              {section.closing && <p>{t(section.closing)}</p>}
            </section>
          ))}

          <section className="space-y-3">
            <h2 className="mt-8 text-xl font-semibold">
              {t("contact.privacyContact")}
            </h2>
            <p>{t("contact.privacyContactBody")}</p>
            <p>
              <strong>{t("contact.email")}</strong>{" "}
              <a
                href={`mailto:${t("contact.privacyContactEmail")}`}
                className="text-secondary dark:text-secondary-foreground"
              >
                {t("contact.privacyContactEmail")}
              </a>
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
