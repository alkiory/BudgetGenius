import {
  ScheduledPayment,
  ScheduledPaymentInput,
} from "./scheduled-payment.entity";

export interface ScheduledPaymentRepository {
  getAll: () => Promise<ScheduledPayment[]>;
  create: (payment: ScheduledPaymentInput) => Promise<ScheduledPayment>;
  update: (
    id: number,
    payment: Partial<ScheduledPaymentInput>,
  ) => Promise<ScheduledPayment>;
  pay: (id: number) => Promise<{ payment: ScheduledPayment }>;
  delete: (id: number) => Promise<{ id: number }>;
}
