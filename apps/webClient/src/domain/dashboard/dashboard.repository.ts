import {
  DashboardOverview,
  ExpenseBreakdown,
  RecentSummary,
} from "./dashboard.entity";

/**
 * Which ledger a read covers. `personal` is the caller's own rows; `group` is
 * the family panel, where only the entries a member published appear.
 */
export type DashboardScope = "personal" | "group";

export interface DashboardRepository {
  getAll(scope?: DashboardScope): Promise<DashboardOverview>;
  getExpenseCategorys(): Promise<ExpenseBreakdown>;
  getRecentSummary(
    limit?: number,
    scope?: DashboardScope,
  ): Promise<RecentSummary>;
}
