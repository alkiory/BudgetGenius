import { HttpCurrencyRepository } from "@adapters/http/currency.repository";
import { shouldRetryQuery } from "@infrastructure/queryClient";
import { useQuery } from "@tanstack/react-query";

/**
 * Drives the warning shown when converted family amounts are based on a late
 * quote. It is cheap and only needs a refresh every few minutes.
 */
export const useCurrencyStatus = () =>
  useQuery({
    queryKey: ["currency-status"],
    queryFn: HttpCurrencyRepository.getStatus,
    staleTime: 15_000,
    gcTime: 5 * 60_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    retry: shouldRetryQuery,
  });
