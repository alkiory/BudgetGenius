import type { Budget } from "@domain/dashboard/budgets/budget.entity";
import { describe, expect, it } from "vitest";
import {
  budgetOverage,
  budgetProgressRatio,
  sortBudgetsByUrgency,
} from "../budget-urgency";

const budget = (overrides: Partial<Budget> = {}): Budget =>
  ({
    id: 1,
    name: "Budget",
    period: "Monthly",
    type: "spending",
    startDate: "2026-12-01",
    endDate: "2026-12-31",
    totalAllocated: 100,
    totalSpent: 0,
    categories: [],
    ...overrides,
  }) as unknown as Budget;

describe("budget urgency", () => {
  it("reports the real ratio and the money above the limit", () => {
    const over = budget({ totalAllocated: 200, totalSpent: 286 });

    expect(budgetProgressRatio(over)).toBeCloseTo(1.43, 5);
    expect(budgetOverage(over)).toBe(86);
  });

  it("never reports an overage for a savings goal", () => {
    const goal = budget({
      type: "savings",
      totalAllocated: 100,
      totalSpent: 150,
    });

    expect(budgetOverage(goal)).toBe(0);
  });

  it("orders over-budget spending first, then closest to the limit, then savings", () => {
    const near = budget({ id: 1, totalSpent: 80 });
    const over150 = budget({ id: 2, totalSpent: 150 });
    const over110 = budget({ id: 3, totalSpent: 110 });
    const savings = budget({ id: 4, type: "savings", totalSpent: 95 });

    const ordered = sortBudgetsByUrgency([near, savings, over110, over150]);

    expect(ordered.map((entry) => entry.id)).toEqual([2, 3, 1, 4]);
  });

  it("keeps a stable order for budgets with the same ratio", () => {
    const first = budget({ id: 9, totalSpent: 50 });
    const second = budget({ id: 4, totalSpent: 50 });

    expect(
      sortBudgetsByUrgency([first, second]).map((entry) => entry.id),
    ).toEqual([4, 9]);
  });
});
