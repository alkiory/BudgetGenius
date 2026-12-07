import type { Budget } from "@domain/dashboard/budgets/budget.entity";
import { isSpendingBudget } from "./budget-urgency";

export type MonthPaceStatus = "on-track" | "tight" | "over";

export interface MonthPace {
  /** Sum of the budgets' limits for the days that fall inside this month. */
  budgeted: number;
  /** The month's spending — the same figure as the dashboard "Total expenses". */
  spent: number;
  /** Spending budgets that overlap this month. */
  monthBudgets: number;
  daysElapsed: number;
  daysInMonth: number;
  daysLeft: number;
  /** Linear close of the month at the current daily rate. */
  projected: number;
  /** Budget left (negative when already over). */
  remaining: number;
  status: MonthPaceStatus;
}

const DAY_MS = 86_400_000;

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

/** UTC midnight of a calendar day, so DST never changes a day count. */
const utcDay = (value: string | Date): number => {
  const [year, month, day] = dayKey(value).split("-").map(Number);
  return Date.UTC(year, month - 1, day);
};

const inclusiveDays = (start: number, end: number): number =>
  Math.floor((end - start) / DAY_MS) + 1;

/**
 * How the current month is tracking against its share of the spending
 * budgets.
 *
 * `spent` is the month's aggregate, passed in from the same dashboard query
 * that renders "Total expenses", so the two surfaces can never disagree.
 * A budget contributes only the part of its limit that falls inside the
 * month: a monthly budget contributes all of it, a yearly budget its daily
 * share (31/365 in December), and a budget that starts or ends mid-month
 * only the days that overlap. Savings goals are excluded because their
 * progress is a target, not a cap.
 *
 * The projection is linear — `month spend / elapsed days * days in month` —
 * which is the honest answer to "where will this month close if nothing
 * changes".
 */
export function computeMonthPace({
  budgets,
  spent,
  now = new Date(),
  timeZone = "UTC",
}: {
  budgets: Budget[] | undefined;
  spent: number;
  now?: Date;
  timeZone?: string;
}): MonthPace {
  const { year, month, day } = calendarDay(now, timeZone);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthStart = Date.UTC(year, month - 1, 1);
  const monthEnd = Date.UTC(year, month, 0);

  let monthBudgets = 0;
  let budgeted = 0;
  for (const budget of budgets ?? []) {
    if (!isSpendingBudget(budget)) continue;

    const start = utcDay(budget.startDate);
    const end = utcDay(budget.endDate);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
      continue;
    }

    const overlapStart = Math.max(start, monthStart);
    const overlapEnd = Math.min(end, monthEnd);
    if (overlapStart > overlapEnd) continue;

    const budgetDays = inclusiveDays(start, end);
    const monthDays = inclusiveDays(overlapStart, overlapEnd);
    budgeted += amount(budget.totalAllocated) * (monthDays / budgetDays);
    monthBudgets += 1;
  }

  const monthlyBudget = money(budgeted);
  const monthSpent = money(spent);
  // The first day of the month still counts as one elapsed day: dividing by
  // zero would turn the first day's spending into an infinite projection.
  const daysElapsed = Math.max(day, 1);
  const projected = money((monthSpent / daysElapsed) * daysInMonth);
  const status: MonthPaceStatus =
    monthlyBudget <= 0
      ? "on-track"
      : monthSpent > monthlyBudget
      ? "over"
      : projected > monthlyBudget
      ? "tight"
      : "on-track";

  return {
    budgeted: monthlyBudget,
    spent: monthSpent,
    monthBudgets,
    daysElapsed,
    daysInMonth,
    daysLeft: daysInMonth - day,
    projected,
    remaining: money(monthlyBudget - monthSpent),
    status,
  };
}
