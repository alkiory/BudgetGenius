import { CardType } from "@domain/cards/card.entity";

export const PAYMENT_DIRECTIONS = ["expense", "income"] as const;
export type PaymentDirection = (typeof PAYMENT_DIRECTIONS)[number];

export const PAYMENT_FREQUENCIES = [
  "weekly",
  "biweekly",
  "monthly",
  "yearly",
] as const;
export type PaymentFrequency = (typeof PAYMENT_FREQUENCIES)[number];

/** The card a schedule moves when its pending occurrence is marked paid. */
export interface PaymentCard {
  id: number;
  name: string;
  type: CardType;
  last4?: string | null;
}

/**
 * A repeating payment the owner typed in: a card bill, a service, a
 * subscription, or the payroll when `direction` is `income`. `nextDueDate`
 * is a plain `YYYY-MM-DD` day and is the only occurrence tracked.
 */
export interface ScheduledPayment {
  id: number;
  name: string;
  direction: PaymentDirection;
  amount: number;
  /** Category the generated transaction is filed under. */
  category: string;
  frequency: PaymentFrequency;
  nextDueDate: string;
  cardId?: number | null;
  card?: PaymentCard | null;
  active: boolean;
}

export type ScheduledPaymentInput = {
  name: string;
  direction: PaymentDirection;
  amount: number;
  category?: string;
  frequency: PaymentFrequency;
  nextDueDate: string;
  cardId?: number | null;
  active?: boolean;
};

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/**
 * Whole days from today to the pending occurrence: negative when it is
 * already late, 0 when it falls today. Plain local days, no time zones.
 */
export const daysUntil = (iso: string, today = new Date()): number =>
  Math.round(
    (startOfDay(new Date(`${iso}T00:00:00`)) - startOfDay(today)) / 86_400_000,
  );

/** Today as the `YYYY-MM-DD` an `<input type="date">` expects. */
export const todayIso = (today = new Date()): string => {
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${today.getFullYear()}-${month}-${day}`;
};
