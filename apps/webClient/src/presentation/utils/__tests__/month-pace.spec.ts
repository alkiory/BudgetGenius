import type { Budget } from "@domain/dashboard/budgets/budget.entity";
import { describe, expect, it } from "vitest";
import { computeMonthPace } from "../month-pace";

type BudgetOverrides = Omit<Partial<Budget>, "startDate" | "endDate"> & {
  startDate?: string | Date;
  endDate?: string | Date;
};

const budget = (overrides: BudgetOverrides = {}): Budget =>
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

const at = (iso: string): Date => new Date(iso);

describe("computeMonthPace", () => {
  it("projects a linear close from the current daily rate", () => {
    const pace = computeMonthPace({
      budgets: [budget({ totalAllocated: 600, totalSpent: 300 })],
      now: at("2026-12-15T12:00:00Z"),
      timeZone: "UTC",
    });

    expect(pace.activeBudgets).toBe(1);
    expect(pace.daysElapsed).toBe(15);
    expect(pace.daysInMonth).toBe(31);
    expect(pace.daysLeft).toBe(16);
    expect(pace.projected).toBe(620);
    expect(pace.remaining).toBe(300);
    expect(pace.status).toBe("tight");
  });

  it("marks an already exceeded budget as over", () => {
    const pace = computeMonthPace({
      budgets: [budget({ totalAllocated: 600, totalSpent: 700 })],
      now: at("2026-12-10T08:00:00Z"),
      timeZone: "UTC",
    });

    expect(pace.status).toBe("over");
    expect(pace.remaining).toBe(-100);
  });

  it("stays on track when the projection fits the budget", () => {
    const pace = computeMonthPace({
      budgets: [budget({ totalAllocated: 600, totalSpent: 200 })],
      now: at("2026-12-15T12:00:00Z"),
      timeZone: "UTC",
    });

    expect(pace.projected).toBe(413.33);
    expect(pace.status).toBe("on-track");
  });

  it("counts only spending budgets active today", () => {
    const pace = computeMonthPace({
      budgets: [
        budget({ id: 1, totalAllocated: 100, totalSpent: 10 }),
        budget({
          id: 2,
          type: "savings",
          totalAllocated: 500,
          totalSpent: 499,
        }),
        budget({
          id: 3,
          totalAllocated: 800,
          totalSpent: 400,
          endDate: "2026-11-30",
        }),
        budget({
          id: 4,
          totalAllocated: 900,
          totalSpent: 450,
          startDate: "2027-01-01",
        }),
      ],
      now: at("2026-12-15T12:00:00Z"),
      timeZone: "UTC",
    });

    expect(pace.activeBudgets).toBe(1);
    expect(pace.budgeted).toBe(100);
    expect(pace.spent).toBe(10);
  });

  it("uses the user's zone to decide which month it is", () => {
    // 23:30 UTC on 31 December is already 1 January in Madrid.
    const pace = computeMonthPace({
      budgets: [],
      now: at("2026-12-31T23:30:00Z"),
      timeZone: "Europe/Madrid",
    });

    expect(pace.daysInMonth).toBe(31);
    expect(pace.daysLeft).toBe(30);
  });

  it("does not divide by zero on the first day of the month", () => {
    const pace = computeMonthPace({
      budgets: [budget({ totalAllocated: 600, totalSpent: 20 })],
      now: at("2026-12-01T09:00:00Z"),
      timeZone: "UTC",
    });

    expect(pace.daysElapsed).toBe(1);
    expect(pace.projected).toBe(620);
    expect(pace.status).toBe("tight");
  });

  it("returns an empty pace when there is no budget to pace against", () => {
    const pace = computeMonthPace({
      budgets: undefined,
      now: at("2026-12-15T12:00:00Z"),
      timeZone: "UTC",
    });

    expect(pace).toMatchObject({
      budgeted: 0,
      spent: 0,
      activeBudgets: 0,
      status: "on-track",
    });
  });
});
