import { PUBLIC_SITE_URL } from "@infrastructure/brand";
import { isNativePlatform } from "@infrastructure/native";
import { resolveLandingBase } from "./landing";

export enum RouteNames {
  Dashboard = "Dashboard",
  Transactions = "Transactions",
  Budgets = "Budgets",
  Cards = "Cards",
  Payments = "Payments",
  Family = "Family",
  Reports = "Reports",
  Income = "Income",
  Profile = "Profile",
  Settings = "Settings",
  Login = "Login",
  Signup = "Signup",
  Logout = "Log out",
  PrivacyPolicy = "Privacy Policy",
  TersmsAndConditions = "Terms and conditions",
  ContactSales = "Contact Sales",
  Changelog = "Changelog",
}

export enum RoutePaths {
  Home = "/",
  PrivacyPolicy = "/privacy-policy",
  TersmsAndConditions = "/terms-and-conditions",
  ContactSales = "/contact-sales",
  Changelog = "/changelog",
  /** Landing route of an invitation link/QR (`/join/<code>`). */
  Join = "/join",
  // Auth
  Auth = "/auth",
  GoogleAuth = "/auth/firebase-login",
  Login = "login",
  Signup = "signup",
  ForgotPassword = "forgot-password",
  ForgotPasswordConfirmation = "forgot-password/confirmation",
  ResetPassword = "reset-password",
  VerifyEmail = "verify-email",
  // Dashboard
  App = "/app",
  Dashboard = "dashboard",
  GroupDashboard = "dashboard/group",
  Onboarding = "onboarding",
  Transactions = "dashboard/transactions",
  Reports = "dashboard/reports",
  Budgets = "dashboard/budgets",
  Cards = "dashboard/cards",
  Payments = "dashboard/payments",
  Family = "dashboard/family",
  Income = "dashboard/income",
  // Catalogue pages registered from the backoffice (`/app/catalog/:key`)
  Catalog = "catalog",
  // Superadmin backoffice (role-gated)
  Superadmin = "superadmin",
  // User section
  Profile = "profile",
  UserDetail = "user/:id",
  Settings = "settings",
}

/**
 * Build full app-route paths from the relative segment values in
 * {@link RoutePaths}. Centralised here so that callers that need to
 * redirect to a specific view (e.g. the post-transaction redirect
 * in `add-transaction-modal.tsx`) share the same path string and a
 * future rename of `Dashboard` only needs to be made in one place.
 *
 * Reference: the `RoutePaths.Dashboard = "dashboard"` and
 * `RoutePaths.Transactions = "dashboard/transactions"` segments are
 * relative to `RoutePaths.App = "/app"`, so the full paths become
 * `/app/dashboard` and `/app/dashboard/transactions`.
 *
 * Each helper resolves its segment at module-scope, so it's a frozen
 * constant — no per-render allocation, no risk of stale path strings
 * from closure capture.
 */
export const APP_PATHS = {
  dashboard: `${RoutePaths.App}/${RoutePaths.Dashboard}`,
  groupDashboard: `${RoutePaths.App}/${RoutePaths.GroupDashboard}`,
  transactions: `${RoutePaths.App}/${RoutePaths.Transactions}`,
  cards: `${RoutePaths.App}/${RoutePaths.Cards}`,
  payments: `${RoutePaths.App}/${RoutePaths.Payments}`,
  family: `${RoutePaths.App}/${RoutePaths.Family}`,
  reports: `${RoutePaths.App}/${RoutePaths.Reports}`,
  onboarding: `${RoutePaths.App}/${RoutePaths.Onboarding}`,
} as const;

/**
 * The changelog is a static Astro page, not an SPA route. In local dev the
 * landing runs on :4321, so anchor links need that origin; production serves
 * the static page from the same origin. Set VITE_LANDING_URL to override.
 */
const landingBase = () =>
  isNativePlatform()
    ? PUBLIC_SITE_URL
    : resolveLandingBase(import.meta.env.VITE_LANDING_URL, import.meta.env.DEV);

export const landingHref = (path: string) => `${landingBase()}${path}`;
