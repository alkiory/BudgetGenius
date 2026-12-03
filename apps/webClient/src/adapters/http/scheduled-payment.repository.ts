import { ScheduledPaymentRepository } from "@domain/payments/scheduled-payment.repository";
import { ScheduledPaymentInput } from "@domain/payments/scheduled-payment.entity";
import api from "@infrastructure/api.config";

export const HttpScheduledPaymentRepository: ScheduledPaymentRepository = {
  async getAll() {
    const response = await api.get("/scheduled-payments");
    return response.data;
  },

  async create(payment: ScheduledPaymentInput) {
    const response = await api.post("/scheduled-payments", payment);
    return response.data;
  },

  async update(id: number, payment: Partial<ScheduledPaymentInput>) {
    const response = await api.put(`/scheduled-payments/${id}`, payment);
    return response.data;
  },

  async pay(id: number, occurrenceDate?: string) {
    const response = await api.post(`/scheduled-payments/${id}/pay`, {
      occurrenceDate,
    });
    return response.data;
  },

  async delete(id: number) {
    const response = await api.delete(`/scheduled-payments/${id}`);
    return response.data;
  },
};
