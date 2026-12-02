export const CARD_TYPE_OPTIONS = ["debit", "credit"] as const;
export type CardType = (typeof CARD_TYPE_OPTIONS)[number];

/**
 * A card the account holder entered by hand. `balance` is available money on
 * a debit card and outstanding debt on a credit card, which draws on
 * `creditLimit`.
 */
export interface Card {
  id: number;
  name: string;
  type: CardType;
  last4?: string | null;
  balance: number;
  creditLimit?: number | null;
}

/** How much of a credit line is still free; debit cards just show their balance. */
export const availableCredit = (card: Card): number =>
  card.type === "credit"
    ? Math.max((card.creditLimit ?? 0) - card.balance, 0)
    : card.balance;
