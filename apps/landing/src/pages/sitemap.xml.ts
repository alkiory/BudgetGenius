import type { APIRoute } from "astro";
import { BRAND_ORIGIN } from "../brand";

interface Entry {
  /** English path; the Spanish one is derived by prefixing /es. */
  path: string;
  priority: string;
  changefreq: "weekly" | "monthly" | "yearly";
  /** Pages served by the app (legal) share one URL for both languages. */
  singleLocale?: boolean;
}

const ENTRIES: Entry[] = [
  { path: "/", priority: "1.0", changefreq: "weekly" },
  { path: "/cookie-policy/", priority: "0.4", changefreq: "yearly" },
  { path: "/changelog/", priority: "0.6", changefreq: "weekly" },
  { path: "/privacy-policy", priority: "0.4", changefreq: "yearly", singleLocale: true },
  { path: "/terms-and-conditions", priority: "0.4", changefreq: "yearly", singleLocale: true },
];

const escapeXml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const GET: APIRoute = ({ site }) => {
  const base = site ?? BRAND_ORIGIN;
  const href = (path: string) => escapeXml(new URL(path, base).href);
  const spanish = (path: string) => (path === "/" ? "/es/" : `/es${path}`);

  const urls = ENTRIES.map((entry) => {
    const alternates = entry.singleLocale
      ? ""
      : `    <xhtml:link rel="alternate" hreflang="en" href="${href(entry.path)}" />
    <xhtml:link rel="alternate" hreflang="es" href="${href(spanish(entry.path))}" />
    <xhtml:link rel="alternate" hreflang="x-default" href="${href(entry.path)}" />
`;

    return `  <url>
    <loc>${href(entry.path)}</loc>
${alternates}    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`;
  });

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join("\n")}
</urlset>
`;

  return new Response(body, {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
};
