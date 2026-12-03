import { Currency } from "@presentation/utils/currencyService";

export type UserSettings = {
  id: number;
  timezone: string;
  currency: Currency;
  locale?: string;
  /**
   * Defaulted to `false` on row creation (DB column DEFAULT FALSE).
   * Toggled to `true` after the onboarding wizard saves the
   * three preferences. Treat `undefined` as `false` defensively
   * so legacy rows that pre-date the migration do not get stuck
   * in a re-prompt loop on a hot-swap recovery.
   */
  hasCompletedOnboarding?: boolean;
  /**
   * Persisted notification preferences (migration 1800000000036).
   * Optional so a slice hydrated before the migration still typechecks;
   * the profile card falls back to the same server defaults.
   */
  emailNotifications?: boolean;
  budgetAlerts?: boolean;
  transactionAlerts?: boolean;
  marketingEmails?: boolean;
};

export function UserSettings({
  id,
  timezone,
  currency,
  locale,
  hasCompletedOnboarding,
  emailNotifications,
  budgetAlerts,
  transactionAlerts,
  marketingEmails,
}: UserSettings) {
  return {
    id,
    timezone,
    currency,
    locale,
    hasCompletedOnboarding,
    emailNotifications,
    budgetAlerts,
    transactionAlerts,
    marketingEmails,
  };
}
