import { HttpCardRepository } from "@adapters/http/card.repository";
import { CardInput } from "@domain/cards/card.repository";
import { shouldRetryQuery } from "@infrastructure/queryClient";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

const STALE_TIME_MS = 30 * 1000;
const GC_TIME_MS = 1000 * 60 * 5;

const CARDS_KEY = ["cards"];

export const useCards = () => {
  return useQuery({
    queryKey: CARDS_KEY,
    queryFn: HttpCardRepository.getAll,
    placeholderData: keepPreviousData,
    retry: shouldRetryQuery,
    staleTime: STALE_TIME_MS,
    gcTime: GC_TIME_MS,
  });
};

export const useCreateCard = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (card: CardInput) => HttpCardRepository.create(card),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CARDS_KEY }),
  });
};

export const useUpdateCard = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, card }: { id: number; card: Partial<CardInput> }) =>
      HttpCardRepository.update(id, card),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CARDS_KEY }),
  });
};

export const useDeleteCard = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => HttpCardRepository.delete(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CARDS_KEY }),
  });
};
