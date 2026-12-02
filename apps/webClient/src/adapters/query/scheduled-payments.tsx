import { HttpScheduledPaymentRepository } from "@adapters/http/scheduled-payment.repository";
import { ScheduledPaymentInput } from "@domain/payments/scheduled-payment.entity";
import { shouldRetryQuery } from "@infrastructure/queryClient";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

const STALE_TIME_MS = 30 * 1000;
const GC_TIME_MS = 1000 * 60 * 5;

const PAYMENTS_KEY = ["scheduled-payments"];
const CARDS_KEY = ["cards"];

export const useScheduledPayments = () => {
  return useQuery({
    queryKey: PAYMENTS_KEY,
    queryFn: HttpScheduledPaymentRepository.getAll,
    retry: shouldRetryQuery,
    staleTime: STALE_TIME_MS,
    gcTime: GC_TIME_MS,
  });
};

export const useCreateScheduledPayment = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payment: ScheduledPaymentInput) =>
      HttpScheduledPaymentRepository.create(payment),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: PAYMENTS_KEY }),
  });
};

export const useUpdateScheduledPayment = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      payment,
    }: {
      id: number;
      payment: Partial<ScheduledPaymentInput>;
    }) => HttpScheduledPaymentRepository.update(id, payment),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: PAYMENTS_KEY }),
  });
};

/** Paying moves the linked card, so its balance is refreshed too. */
export const usePayScheduledPayment = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => HttpScheduledPaymentRepository.pay(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: PAYMENTS_KEY });
      queryClient.invalidateQueries({ queryKey: CARDS_KEY });
    },
  });
};

export const useDeleteScheduledPayment = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => HttpScheduledPaymentRepository.delete(id),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: PAYMENTS_KEY }),
  });
};
