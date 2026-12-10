import { Budget, BudgetCategory, ReconciliationQueue } from "./budget.entity";

export type QueryParam = {
  budgetId?: number;
  name?: string;
};

/**
 * One deposit into a savings goal: it bumps the goal, writes a ledger row and
 * takes the money out of the chosen account.
 */
export type SavingsContributionInput = {
  categoryId: number;
  /** Account the money leaves. */
  cardId: number;
  amount: number;
  /** Calendar day (`YYYY-MM-DD`) the money was put aside. */
  date: string;
  description?: string;
};

/** One ledger row the caller wrote into a budget category. */
export type ContributionRow = {
  id: number;
  date: string;
  description: string;
  category: string;
  amount: number;
  cardId: number | null;
  isSavingsDeposit: boolean;
};

export type SavingsContributionResult = {
  transaction: {
    id: number;
    date: string;
    description: string;
    category: string;
    amount: number;
  };
  category: BudgetCategory;
  budget: Budget;
};

export interface BudgetRepository {
  getAll: (scope?: "personal" | "group") => Promise<Budget[]>;
  getAllCategoriesByQuery: (query: QueryParam) => Promise<BudgetCategory[]>;
  getBudget: (budgetId: number) => Promise<Budget>;
  createBudget: (budget: Partial<Budget>) => Promise<Budget>;
  updateBudget: (budget: Partial<Budget>) => Promise<Budget>;
  deleteBudget: (budgetId: number) => Promise<void>;
  createBudgetCategory: (
    category: Partial<BudgetCategory>,
  ) => Promise<BudgetCategory>;
  updateBudgetCategory: (
    category: Partial<BudgetCategory> & {
      /** Account a shared contribution is paid from (members only). */
      cardId?: number;
    },
  ) => Promise<BudgetCategory>;
  /** Atomic: goal bump + transaction in one API call. */
  contributeToSavings: (
    payload: SavingsContributionInput,
  ) => Promise<SavingsContributionResult>;
  deleteBudgetCategory: (categoryId: number) => Promise<void>;
  /** The caller's own rows linked to one category, newest first. */
  getCategoryContributions: (
    categoryId: number,
  ) => Promise<ContributionRow[]>;
  getReconciliation: () => Promise<ReconciliationQueue>;
  reconcileExpense: (
    transactionId: number,
    budgetCategoryId: number,
  ) => Promise<{ id: number; budgetCategoryId: number }>;
}
