import { matchPath } from "react-router";
import { RoutePaths } from "./routes";

const APP = RoutePaths.App;
const AUTH = RoutePaths.Auth;

/**
 * Full screen patterns, built from the same RoutePaths the router uses.
 * The enum stores relative segments for nested routes, so the parent path has
 * to be prepended here.
 */
const PAGE_VIEW_PATTERNS = [
  RoutePaths.Home,
  `${RoutePaths.Join}/:code`,
  RoutePaths.PrivacyPolicy,
  RoutePaths.TersmsAndConditions,
  RoutePaths.ContactSales,
  `${AUTH}/${RoutePaths.Login}`,
  `${AUTH}/${RoutePaths.Signup}`,
  `${AUTH}/${RoutePaths.ForgotPassword}`,
  `${AUTH}/${RoutePaths.ForgotPasswordConfirmation}`,
  `${AUTH}/${RoutePaths.ResetPassword}`,
  `${APP}/${RoutePaths.Onboarding}`,
  `${APP}/${RoutePaths.Dashboard}`,
  `${APP}/${RoutePaths.Transactions}`,
  `${APP}/${RoutePaths.Reports}`,
  `${APP}/${RoutePaths.Budgets}`,
  `${APP}/${RoutePaths.Cards}`,
  `${APP}/${RoutePaths.Payments}`,
  `${APP}/${RoutePaths.Family}`,
  `${APP}/${RoutePaths.Income}`,
  `${APP}/${RoutePaths.Catalog}`,
  `${APP}/${RoutePaths.Catalog}/:key`,
  `${APP}/${RoutePaths.Superadmin}`,
  `${APP}/${RoutePaths.Profile}`,
  `${APP}/${RoutePaths.UserDetail}`,
];

/**
 * Maps a browser pathname to the route pattern that names the screen.
 *
 * Keeping the pattern (instead of the concrete path) stops dynamic data such
 * as invitation codes, catalogue keys and user ids from reaching Analytics.
 * Query strings are intentionally not considered: callers pass pathname only,
 * because auth links carry tokens in the query.
 */
export function pageViewPath(pathname: string): string {
  return (
    PAGE_VIEW_PATTERNS.find((pattern) =>
      Boolean(matchPath({ path: pattern, end: true }, pathname)),
    ) ?? "*"
  );
}
