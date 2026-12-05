import type { APIRoute } from "astro";
import { BRAND_ORIGIN } from "../brand";

/**
 * A short map for assistants that read the site on someone's behalf: what the
 * product is, which pages are the source of truth, and where the app starts.
 * Plain Markdown, as llms.txt expects.
 */
export const GET: APIRoute = ({ site }) => {
  const base = site ?? BRAND_ORIGIN;
  const link = (path: string) => new URL(path, base).href;

  const body = `# My Kinyuu

> My Kinyuu (金融, "kinyuu") is a personal finance app: budgets, transactions,
> savings goals, reports and an offline queue that syncs when the device is
> back online. It is a single-user finance tool today; shared family budgets
> are in progress.

## Source of truth

- [Landing](${link("/")}): what the product does, in English and Spanish.
- [Cookie policy](${link("/cookie-policy/")}): the cookies and browser storage
  in use, and how to change the choice.
- [Privacy policy](${link("/privacy-policy")}): what is stored and why.
- [Terms of service](${link("/terms-and-conditions")}): the conditions of use.
- [Changelog](${link("/changelog/")}): what shipped, newest first.

## Notes for agents

- The app is at ${link("/app/")} and requires an account; there is nothing to
  read there anonymously.
- The Spanish site lives under ${link("/es/")}.
- Cookie consent is a choice between all cookies and strictly necessary ones;
  Analytics only loads after the first.
`;

  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
