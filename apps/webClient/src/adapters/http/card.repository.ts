import { CardRepository, CardInput } from "@domain/cards/card.repository";
import api from "@infrastructure/api.config";

export const HttpCardRepository: CardRepository = {
  async getAll() {
    const response = await api.get("/cards");
    return response.data;
  },

  async create(card: CardInput) {
    const response = await api.post("/cards", card);
    return response.data;
  },

  async update(id: number, card: Partial<CardInput>) {
    const response = await api.put(`/cards/${id}`, card);
    return response.data;
  },

  async delete(id: number) {
    const response = await api.delete(`/cards/${id}`);
    return response.data;
  },
};
