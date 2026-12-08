import { trackPageView } from "@infrastructure/firebaseConfig";
import { pageViewPath } from "@presentation/utils/page-view-path";
import { useEffect } from "react";
import { useLocation } from "react-router";

/**
 * Reports a GA4 page_view for each SPA screen. Firebase's automatic page_view
 * is disabled in startAnalytics, so this is the only route tracker; the
 * module-level last-page guard dedupes the initial screen against
 * startAnalytics. Paths are normalized to route patterns so ids and tokens
 * never reach Analytics.
 */
export function RoutePageViews() {
  const { pathname } = useLocation();

  useEffect(() => {
    trackPageView(pageViewPath(pathname), document.title);
  }, [pathname]);

  return null;
}
