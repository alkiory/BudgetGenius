export const CARD_TYPE_OPTIONS = ["debit", "credit"] as const;
export type CardType = (typeof CARD_TYPE_OPTIONS)[number];

/** Colors a card can be given explicitly. `null` keeps the type default. */
export const CARD_COLORS = ["cyan", "purple", "blue", "green"] as const;
export type CardColor = (typeof CARD_COLORS)[number];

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
  color?: string | null;
}

/** Gradients used when a card has no explicit color. */
export const CARD_DEFAULT_GRADIENTS: Record<CardType, string> = {
  debit: "from-teal-500/90 via-cyan-600/90 to-slate-900",
  credit: "from-indigo-500/90 via-violet-600/90 to-slate-900",
};

/** Gradients for the explicit card colors. */
export const CARD_COLOR_GRADIENTS: Record<CardColor, string> = {
  cyan: "from-teal-500/90 via-cyan-600/90 to-slate-900",
  purple: "from-indigo-500/90 via-violet-600/90 to-slate-900",
  blue: "from-sky-500/90 via-blue-600/90 to-slate-900",
  green: "from-emerald-500/90 via-green-600/90 to-slate-900",
};

/** The gradient a card paints with: its own color, or the type default. */
export const cardGradient = (card: Card): string =>
  card.color
    ? CARD_COLOR_GRADIENTS[card.color as CardColor]
    : CARD_DEFAULT_GRADIENTS[card.type];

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
