import {
  createFamily,
  createFamilyInvite,
  getFamily,
  joinFamily,
  leaveFamily,
  updateMySharing,
} from "@application/dashboard/family/family.service";
import type { MemberSharing } from "@domain/family/family.entity";
import { shouldRetryQuery } from "@infrastructure/queryClient";
import {
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

const STALE_TIME_MS = 30 * 1000;
const GC_TIME_MS = 1000 * 60 * 5;

/**
 * Joining, leaving or changing what you share moves the dashboard and both
 * lists, so those caches are dropped with the family itself.
 */
const invalidateFamilyData = (queryClient: QueryClient) => {
  for (const queryKey of [
    "family",
    "dashboard",
    "transactions",
    "budgets",
    "recent-summary",
  ]) {
    queryClient.invalidateQueries({ queryKey: [queryKey] });
  }
};

export const useFetchFamily = () => {
  return useQuery({
    queryKey: ["family"],
    queryFn: getFamily,
    retry: shouldRetryQuery,
    staleTime: STALE_TIME_MS,
    gcTime: GC_TIME_MS,
  });
};

export const useCreateFamily = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => createFamily(name),
    onSuccess: () => invalidateFamilyData(queryClient),
  });
};

export const useCreateFamilyInvite = () => {
  return useMutation({ mutationFn: () => createFamilyInvite() });
};

export const useJoinFamily = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      code,
      sharing,
    }: {
      code: string;
      sharing: Partial<MemberSharing>;
    }) => joinFamily(code, sharing),
    onSuccess: () => invalidateFamilyData(queryClient),
  });
};

export const useUpdateMySharing = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sharing: Partial<MemberSharing>) => updateMySharing(sharing),
    onSuccess: () => invalidateFamilyData(queryClient),
  });
};

export const useLeaveFamily = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => leaveFamily(),
    onSuccess: () => invalidateFamilyData(queryClient),
  });
};
