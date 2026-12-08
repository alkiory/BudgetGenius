import type { Budget } from "@domain/dashboard/budgets/budget.entity";

const amount = (value: number | undefined | null): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

/** A savings goal is not a spending cap, so it can never be "over budget". */
export const isSpendingBudget = (budget: Budget): boolean =>
  budget.type !== "savings";

/** Spent / limit. A budget without a positive limit reports 0. */
export function budgetProgressRatio(budget: Budget): number {
  const allocated = amount(budget.totalAllocated);
  if (allocated <= 0) return 0;
  return amount(budget.totalSpent) / allocated;
}

/** Real money above the limit; 0 for savings goals and unspent budgets. */
export function budgetOverage(budget: Budget): number {
  if (!isSpendingBudget(budget)) return 0;
  const over = amount(budget.totalSpent) - amount(budget.totalAllocated);
  return over > 0 ? over : 0;
}

/**
 * Most urgent first: spending budgets already over their limit (the biggest
 * overage first), then the spending budgets closest to it, then savings goals
 * closest to their target. Ties fall back to the id so the widget order is
 * stable between refetches.
 */
export function sortBudgetsByUrgency(budgets: Budget[]): Budget[] {
  return [...budgets].sort((a, b) => {
    const spendingA = isSpendingBudget(a);
    const spendingB = isSpendingBudget(b);
    if (spendingA !== spendingB) return spendingA ? -1 : 1;

    if (spendingA) {
      const overA = budgetOverage(a) > 0;
      const overB = budgetOverage(b) > 0;
      if (overA !== overB) return overA ? -1 : 1;
    }

    const byRatio = budgetProgressRatio(b) - budgetProgressRatio(a);
    if (byRatio !== 0) return byRatio;
    return Number(a.id) - Number(b.id);
  });
}
