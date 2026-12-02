import { Card } from "./card.entity";

export type CardInput = Omit<Card, "id">;

export interface CardRepository {
  getAll: () => Promise<Card[]>;
  create: (card: CardInput) => Promise<Card>;
  update: (id: number, card: Partial<CardInput>) => Promise<Card>;
  delete: (id: number) => Promise<{ id: number }>;
}
