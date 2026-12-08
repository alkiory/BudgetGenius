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
  it("uses the month's spend passed in, not the budget totals", () => {
    const pace = computeMonthPace({
      budgets: [budget({ totalAllocated: 600, totalSpent: 999 })],
      spent: 300,
      now: at("2026-12-15T12:00:00Z"),
      timeZone: "UTC",
    });

    // Same figure as the dashboard's "Total expenses", so the two cards agree.
    expect(pace.spent).toBe(300);
    expect(pace.remaining).toBe(300);
  });

  it("projects a linear close from the current daily rate", () => {
    const pace = computeMonthPace({
      budgets: [budget({ totalAllocated: 600 })],
      spent: 300,
      now: at("2026-12-15T12:00:00Z"),
      timeZone: "UTC",
    });

    expect(pace.monthBudgets).toBe(1);
    expect(pace.daysElapsed).toBe(15);
    expect(pace.daysInMonth).toBe(31);
    expect(pace.daysLeft).toBe(16);
    expect(pace.projected).toBe(620);
    expect(pace.status).toBe("tight");
  });

  it("marks an already exceeded budget as over", () => {
    const pace = computeMonthPace({
      budgets: [budget({ totalAllocated: 600 })],
      spent: 700,
      now: at("2026-12-10T08:00:00Z"),
      timeZone: "UTC",
    });

    expect(pace.status).toBe("over");
    expect(pace.remaining).toBe(-100);
  });

  it("stays on track when the projection fits the budget", () => {
    const pace = computeMonthPace({
      budgets: [budget({ totalAllocated: 600 })],
      spent: 200,
      now: at("2026-12-15T12:00:00Z"),
      timeZone: "UTC",
    });

    expect(pace.projected).toBe(413.33);
    expect(pace.status).toBe("on-track");
  });

  it("counts a yearly budget by its proportional share of the month", () => {
    const pace = computeMonthPace({
      budgets: [
        budget({
          totalAllocated: 1200,
          startDate: "2026-01-01",
          endDate: "2026-12-31",
        }),
      ],
      spent: 50,
      now: at("2026-12-15T12:00:00Z"),
      timeZone: "UTC",
    });

    // 1,200 over 365 days → 31/365 of it belongs to December.
    expect(pace.monthBudgets).toBe(1);
    expect(pace.budgeted).toBe(101.92);
  });

  it("counts only the days of a budget that overlap the month", () => {
    const pace = computeMonthPace({
      budgets: [
        budget({
          totalAllocated: 620,
          startDate: "2026-11-15",
          endDate: "2026-12-15",
        }),
      ],
      spent: 100,
      now: at("2026-12-15T12:00:00Z"),
      timeZone: "UTC",
    });

    // 620 over 31 days, of which 15 (1–15 December) fall in the month.
    expect(pace.budgeted).toBe(300);
  });

  it("adds the monthly share of two budgets that overlap in time", () => {
    const pace = computeMonthPace({
      budgets: [
        budget({ id: 1, totalAllocated: 100 }),
        budget({
          id: 2,
          totalAllocated: 1200,
          startDate: "2026-01-01",
          endDate: "2026-12-31",
        }),
      ],
      spent: 0,
      now: at("2026-12-15T12:00:00Z"),
      timeZone: "UTC",
    });

    // Each budget is an independent limit, so their in-month shares add up.
    expect(pace.monthBudgets).toBe(2);
    expect(pace.budgeted).toBe(201.92);
  });

  it("ignores savings goals and budgets that do not overlap the month", () => {
    const pace = computeMonthPace({
      budgets: [
        budget({ id: 1, totalAllocated: 100 }),
        budget({ id: 2, type: "savings", totalAllocated: 500 }),
        budget({
          id: 3,
          totalAllocated: 800,
          startDate: "2026-10-01",
          endDate: "2026-11-30",
        }),
        budget({
          id: 4,
          totalAllocated: 900,
          startDate: "2027-01-01",
          endDate: "2027-01-31",
        }),
      ],
      spent: 10,
      now: at("2026-12-15T12:00:00Z"),
      timeZone: "UTC",
    });

    expect(pace.monthBudgets).toBe(1);
    expect(pace.budgeted).toBe(100);
    expect(pace.spent).toBe(10);
  });

  it("uses the user's zone to decide which month it is", () => {
    // 23:30 UTC on 31 December is already 1 January in Madrid, so a December
    // budget no longer overlaps the month being displayed.
    const pace = computeMonthPace({
      budgets: [budget()],
      spent: 0,
      now: at("2026-12-31T23:30:00Z"),
      timeZone: "Europe/Madrid",
    });

    expect(pace.daysInMonth).toBe(31);
    expect(pace.daysLeft).toBe(30);
    expect(pace.monthBudgets).toBe(0);
  });

  it("does not divide by zero on the first day of the month", () => {
    const pace = computeMonthPace({
      budgets: [budget({ totalAllocated: 600 })],
      spent: 20,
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
      spent: 0,
      now: at("2026-12-15T12:00:00Z"),
      timeZone: "UTC",
    });

    expect(pace).toMatchObject({
      budgeted: 0,
      spent: 0,
      monthBudgets: 0,
      status: "on-track",
    });
  });
});
