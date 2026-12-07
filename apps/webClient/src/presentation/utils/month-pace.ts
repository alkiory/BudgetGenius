import type { Budget } from "@domain/dashboard/budgets/budget.entity";
import { isSpendingBudget } from "./budget-urgency";

export type MonthPaceStatus = "on-track" | "tight" | "over";

export interface MonthPace {
  /** Sum of the limits of the spending budgets active today. */
  budgeted: number;
  /** Sum of what those budgets have spent so far. */
  spent: number;
  activeBudgets: number;
  daysElapsed: number;
  daysInMonth: number;
  daysLeft: number;
  /** Linear close of the month at the current daily rate. */
  projected: number;
  /** Budget left (negative when already over). */
  remaining: number;
  status: MonthPaceStatus;
}

const money = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

const amount = (value: number | undefined | null): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const pad = (value: number): string => String(value).padStart(2, "0");

/**
 * Calendar day in the user's zone. The dashboard sums the month the account
 * is living in; reading `Date` getters would use the device zone and, close
 * to midnight, name a different month than the API aggregates.
 */
const calendarDay = (now: Date, timeZone: string) => {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timeZone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const pick = (type: string): number =>
      Number(parts.find((part) => part.type === type)?.value);
    const year = pick("year");
    const month = pick("month");
    const day = pick("day");
    if (!year || !month || !day) throw new Error("incomplete date");
    return { year, month, day };
  } catch {
    // An invalid IANA zone must not break the dashboard; UTC is the fallback.
    return {
      year: now.getUTCFullYear(),
      month: now.getUTCMonth() + 1,
      day: now.getUTCDate(),
    };
  }
};

/** `YYYY-MM-DD` of a date column, which arrives as a `Date` or a string. */
const dayKey = (value: string | Date): string => {
  if (typeof value === "string") return value.slice(0, 10);
  return `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}-${pad(
    value.getUTCDate(),
  )}`;
};

/**
 * How the current month is tracking against the spending budgets active
 * today.
 *
 * Only budgets whose window contains today count: a budget that already ended
 * (or has not started) is not part of the limit the user is pacing against.
 * Savings goals are excluded because their progress is a target, not a cap.
 * The projection is linear — `spent / elapsed days * days in month` — which
 * is the honest answer to "where will this month close if nothing changes".
 */
export function computeMonthPace({
  budgets,
  now = new Date(),
  timeZone = "UTC",
}: {
  budgets: Budget[] | undefined;
  now?: Date;
  timeZone?: string;
}): MonthPace {
  const { year, month, day } = calendarDay(now, timeZone);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const today = `${year}-${pad(month)}-${pad(day)}`;

  const active = (budgets ?? []).filter(
    (budget) =>
      isSpendingBudget(budget) &&
      dayKey(budget.startDate) <= today &&
      today <= dayKey(budget.endDate),
  );

  const budgeted = money(
    active.reduce((sum, budget) => sum + amount(budget.totalAllocated), 0),
  );
  const spent = money(
    active.reduce((sum, budget) => sum + amount(budget.totalSpent), 0),
  );
  // The first day of the month still counts as one elapsed day: dividing by
  // zero would turn the first day's spending into an infinite projection.
  const daysElapsed = Math.max(day, 1);
  const projected = money((spent / daysElapsed) * daysInMonth);
  const status: MonthPaceStatus =
    budgeted <= 0
      ? "on-track"
      : spent > budgeted
      ? "over"
      : projected > budgeted
      ? "tight"
      : "on-track";

  return {
    budgeted,
    spent,
    activeBudgets: active.length,
    daysElapsed,
    daysInMonth,
    daysLeft: daysInMonth - day,
    projected,
    remaining: money(budgeted - spent),
    status,
  };
}
