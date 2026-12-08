export const CARD_TYPE_OPTIONS = ["debit", "credit"] as const;
export type CardType = (typeof CARD_TYPE_OPTIONS)[number];

/** Debit and credit cards share the same four product slots. */
export const MAX_CARDS_PER_USER = 4;

/** Stable code returned by the API when a fifth card is rejected. */
export const CARD_LIMIT_REACHED_CODE = "CARD_LIMIT_REACHED";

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

/** The add action is available until the fourth card exists. */
export const hasReachedCardLimit = (
  cards: readonly Card[] | null | undefined,
): boolean => (cards?.length ?? 0) >= MAX_CARDS_PER_USER;

/** Reads the API's stable code without depending on Axios in the domain. */
export const isCardLimitReachedError = (error: unknown): boolean => {
  const code = (
    error as {
      response?: { data?: { code?: unknown } };
    }
  )?.response?.data?.code;
  return code === CARD_LIMIT_REACHED_CODE;
};
