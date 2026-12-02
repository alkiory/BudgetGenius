import { landingHref } from "@presentation/utils/routes";
import { useTranslation } from "react-i18next";

/**
 * Privacy, cookies and terms read as one set, so each page links to the other
 * two instead of making the reader go back to the landing to find them. The
 * documents themselves live on the landing, which is why these are plain
 * links and not router routes.
 */
export function LegalPageLinks() {
  const { t } = useTranslation();

  const links = [
    { key: "privacy", href: landingHref("/privacy-policy"), label: t("contact.privacyPolicy") },
    { key: "cookies", href: landingHref("/cookie-policy/"), label: t("contact.cookiePolicy") },
    { key: "terms", href: landingHref("/terms-and-conditions"), label: t("contact.termsOfService") },
  ];

  return (
    <nav className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
      {links.map((link) => (
        <a
          key={link.key}
          href={link.href}
          className="text-teal-700 underline underline-offset-4 dark:text-teal-300"
        >
          {link.label}
        </a>
      ))}
    </nav>
  );
}
