import { HttpBudgetRepository } from "@adapters/http/budget.repository";
import { HttpDashboardRepository } from "@adapters/http/dashboard.repository";
import { HttpTransactionRepository } from "@adapters/http/transaction.repository";
import { Budget } from "@domain/dashboard/budgets/budget.entity";
import { DashboardScope } from "@domain/dashboard/dashboard.repository";
import {
  QueryParam,
  SavingsContributionInput,
} from "@domain/dashboard/budgets/budget.repository";
import { TransactionTypeFilter } from "@domain/dashboard/transactions/transaction.entity";
import { shouldRetryQuery } from "@infrastructure/queryClient";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

const STALE_TIME_MS = 30 * 1000;
const GC_TIME_MS = 1000 * 60 * 5;

export const useFetchDashboard = (scope?: DashboardScope) => {
  return useQuery({
    queryKey: ["dashboard", scope ?? "personal"],
    queryFn: () => HttpDashboardRepository.getAll(scope),
    // Invalidation after a mutation must keep the current figures on screen
    // until the new ones arrive; otherwise the page falls back to its skeleton
    // and the totals are repainted instead of counted to their new value.
    placeholderData: keepPreviousData,
    retry: shouldRetryQuery,
    staleTime: STALE_TIME_MS,
    gcTime: GC_TIME_MS,
  });
};

export const useFetchExpenseCategories = () => {
  return useQuery({
    queryKey: ["expense-categories"],
    queryFn: HttpDashboardRepository.getExpenseCategorys,
    retry: shouldRetryQuery,
    staleTime: STALE_TIME_MS,
    gcTime: GC_TIME_MS,
  });
};

export const useFetchTransactions = (
  offset: number,
  limit: number,
  type?: TransactionTypeFilter,
  scope?: "personal" | "group",
) => {
  return useQuery({
    queryKey: [
      "transactions",
      offset,
      limit,
      ...(type ? [type] : []),
      ...(scope ? [scope] : []),
    ],
    queryFn: () => HttpTransactionRepository.getAll(offset, limit, type, scope),
    placeholderData: keepPreviousData,
    retry: shouldRetryQuery,
    staleTime: STALE_TIME_MS,
    gcTime: GC_TIME_MS,
  });
};

export const useFetchBudgets = (scope?: DashboardScope) => {
  return useQuery({
    queryKey: ["budgets", scope ?? "personal"],
    queryFn: () => HttpBudgetRepository.getAll(scope),
    placeholderData: keepPreviousData,
    retry: shouldRetryQuery,
    staleTime: STALE_TIME_MS,
    gcTime: GC_TIME_MS,
  });
};

/**
 * Creates a budget from any surface (the page composer's live tools included)
 * and refreshes both the budgets list and the dashboard aggregates.
 */
export const useCreateBudget = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (budget: Partial<Budget>) =>
      HttpBudgetRepository.createBudget(budget),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["budgets"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
};

/**
 * Deposit into a savings goal. The API writes the goal bump and its ledger
 * transaction together; refreshing the lists here keeps every surface in sync.
 */
export const useContributeToSavings = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: SavingsContributionInput) =>
      HttpBudgetRepository.contributeToSavings(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["budgets"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      queryClient.invalidateQueries({ queryKey: ["recent-summary"] });
    },
  });
};

/**
 * The caller's own contributions to one budget category. Loaded only when the
 * list is opened: a budget holds many categories and each one would otherwise
 * cost a request on every visit.
 */
export const useFetchCategoryContributions = (
  categoryId: number,
  enabled: boolean,
) => {
  return useQuery({
    queryKey: ["budget-contributions", categoryId],
    queryFn: () => HttpBudgetRepository.getCategoryContributions(categoryId),
    retry: shouldRetryQuery,
    enabled: enabled && !!categoryId,
    staleTime: STALE_TIME_MS,
    gcTime: GC_TIME_MS,
  });
};

export const useFetchReconciliation = (enabled = true) => {
  return useQuery({
    queryKey: ["budget-reconciliation"],
    queryFn: HttpBudgetRepository.getReconciliation,
    retry: shouldRetryQuery,
    enabled,
    staleTime: STALE_TIME_MS,
    gcTime: GC_TIME_MS,
  });
};

export const useFetchBudgetCategories = ({ budgetId, name }: QueryParam) => {
  const query = { budgetId, name };
  return useQuery({
    queryKey: ["budget-categories", budgetId],
    queryFn: () => HttpBudgetRepository.getAllCategoriesByQuery(query),
    retry: shouldRetryQuery,
    enabled: !!budgetId,
    staleTime: STALE_TIME_MS,
    gcTime: GC_TIME_MS,
  });
};

export const useFetchRecentSummary = (limit: number = 50) => {
  return useQuery({
    queryKey: ["recent-summary", limit],
    queryFn: () => HttpDashboardRepository.getRecentSummary(limit),
    placeholderData: keepPreviousData,
    retry: shouldRetryQuery,
    staleTime: STALE_TIME_MS,
    gcTime: GC_TIME_MS,
  });
};
