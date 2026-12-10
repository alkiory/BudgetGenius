/** Colors a card can be given explicitly. `null` keeps the type default. */
export const CARD_COLORS = ["cyan", "purple", "blue", "green"] as const;
export type CardColor = (typeof CARD_COLORS)[number];
