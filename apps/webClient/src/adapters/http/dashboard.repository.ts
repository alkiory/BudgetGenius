import { DashboardRepository } from "@domain/dashboard/dashboard.repository";
import api from "@infrastructure/api.config";

const DEFAULT_RECENT_SUMMARY_LIMIT = 50;

// The API reads `scope=group` as "the rows my family published"; omitting it
// keeps the caller's own ledger, which is what every existing call gets.
const scopeParams = (scope?: "personal" | "group") =>
  scope === "group" ? { scope } : undefined;

export const HttpDashboardRepository: DashboardRepository = {
  async getAll(scope) {
    const response = await api.get("/dashboard/overview", {
      params: scopeParams(scope),
    });
    return response.data;
  },

  async getExpenseCategorys() {
    const response = await api.get("/dashboard/expense-breakdown");
    return response.data;
  },

  async getRecentSummary(limit = DEFAULT_RECENT_SUMMARY_LIMIT, scope) {
    const response = await api.get("/dashboard/recent-summary", {
      params: { limit, ...scopeParams(scope) },
    });
    return response.data;
  },
};
