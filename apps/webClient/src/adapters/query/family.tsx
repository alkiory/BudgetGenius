import {
  createFamily,
  createFamilyInvite,
  getFamily,
  joinFamily,
  leaveFamily,
  removeFamilyMember,
  updateMySharing,
  uploadFamilyImage,
} from "@application/dashboard/family/family.service";
import type { MemberSharing } from "@domain/family/family.entity";
import { isNativePlatform } from "@infrastructure/native";
import { shouldRetryQuery } from "@infrastructure/queryClient";
import {
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect } from "react";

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
    "currency-status",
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
    // Safety net for the live stream: the native WebView has no cookie
    // channel for SSE and a second API replica would not share the in-process
    // channel, so a family change is never more than this far away.
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  });
};

/**
 * Subscribes the open family page to `/groups/events`.
 *
 * The event is only a nudge: every device answers by invalidating its own
 * family and dashboard caches, so the owner sees somebody join (and what they
 * share) without reloading, and the joiner sees the family's choices at once.
 * Browsers reconnect on their own; the query's timed refetch covers the cases
 * where the stream cannot be opened.
 */
export const useFamilyLiveUpdates = () => {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (isNativePlatform() || typeof EventSource === "undefined") return;

    const base = (import.meta.env.VITE_API_URL as string | undefined) ?? "/api";
    const source = new EventSource(`${base}/groups/events`, {
      withCredentials: true,
    });
    const onChange = () => invalidateFamilyData(queryClient);
    source.addEventListener("family", onChange);

    return () => {
      source.removeEventListener("family", onChange);
      source.close();
    };
  }, [queryClient]);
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

export const useUploadFamilyImage = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dataUrl: string) => uploadFamilyImage(dataUrl),
    onSuccess: () => invalidateFamilyData(queryClient),
  });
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

export const useRemoveFamilyMember = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: number) => removeFamilyMember(userId),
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
