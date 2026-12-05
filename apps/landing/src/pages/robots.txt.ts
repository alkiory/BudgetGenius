import type { APIRoute } from "astro";
import { BRAND_ORIGIN } from "../brand";

/**
 * Crawl rules for the public landing. The signed-in app and its auth screens
 * are behind an account and have nothing worth indexing, so they stay out;
 * the marketing pages, the legal pages and the changelog stay in.
 *
 * The assistant crawlers are allowed on purpose: people ask ChatGPT, Claude
 * and Perplexity about products, and being readable there is the "agentic
 * navigation" half of this task. The bulk SEO harvesters below are the ones
 * that add load and no readers.
 *
 * None of this is enforcement: robots.txt is advisory. The security headers in
 * firebase.json and the server-side session checks are what actually protect
 * the app.
 */
const ALLOWED_AGENTS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-Web",
  "PerplexityBot",
  "Google-Extended",
];

const BLOCKED_AGENTS = [
  "AhrefsBot",
  "SemrushBot",
  "MJ12bot",
  "DotBot",
  "Bytespider",
  "PetalBot",
  "DataForSeoBot",
];

export const GET: APIRoute = ({ site }) => {
  const base = site ?? BRAND_ORIGIN;
  const sitemap = new URL("/sitemap.xml", base).href;

  const allowed = ALLOWED_AGENTS.map(
    (agent) => `User-agent: ${agent}\nAllow: /\n`,
  ).join("\n");

  const blocked = BLOCKED_AGENTS.map(
    (agent) => `User-agent: ${agent}\nDisallow: /\n`,
  ).join("\n");

  const body = `# My Kinyuu
# Search engines and the assistants people ask about products are welcome on
# the public pages. The app itself is behind an account.

User-agent: *
Allow: /
Disallow: /app/
Disallow: /auth/
Disallow: /contact-sales

# Assistant and AI-search crawlers, allowed explicitly.
${allowed}
# Bulk SEO crawlers and scrapers: no readers, only load.
${blocked}
Sitemap: ${sitemap}
`;

  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
