import type { CurrencyStatus } from "@domain/currency/currency-status.entity";
import api from "@infrastructure/api.config";

export const HttpCurrencyRepository = {
  async getStatus(): Promise<CurrencyStatus> {
    const { data } = await api.get<CurrencyStatus>("/currency/status");
    return data;
  },
};
