import { LANDING_URL } from "@presentation/utils/landing";
import { useEffect } from "react";

/**
 * The legal documents are public marketing pages, not app screens: they are
 * indexed by search engines, linked from the footer and read before signup.
 * Keeping a second copy inside the SPA made the two diverge, so this route
 * only forwards old bookmarks to the landing document.
 */
export default function LegalRedirect({ path }: { path: string }) {
  useEffect(() => {
    const base = LANDING_URL === "/" ? "" : LANDING_URL;
    window.location.replace(`${base}${path}`);
  }, [path]);

  return null;
}
