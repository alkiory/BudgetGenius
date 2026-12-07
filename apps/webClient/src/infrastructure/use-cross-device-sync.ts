import { RootState } from "@adapters/store/rootStore";
import api from "@infrastructure/api.config";
import { isNativePlatform } from "@infrastructure/native";
import { shouldRetryQuery } from "@infrastructure/queryClient";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useSelector } from "react-redux";

/** Query roots that hold account or shared-family data. */
const SYNCED_QUERY_KEYS = [
  "dashboard",
  "transactions",
  "budgets",
  "budget-categories",
  "budget-reconciliation",
  "expense-categories",
  "recent-summary",
  "reports",
  "announcements",
  "user-settings",
  "family",
  "currency-status",
] as const;

const invalidateAccountQueries = (queryClient: QueryClient) => {
  for (const key of SYNCED_QUERY_KEYS) {
    void queryClient.invalidateQueries({ queryKey: [key] });
  }
};

/**
 * Keeps every open client of one account in step.
 *
 * Browsers subscribe to the authenticated `/groups/events` stream, so a shared
 * family write invalidates the visible queries immediately. The same hook also
 * polls `GET /sync/revision` (a tiny aggregate query) as a fallback: the
 * Capacitor WebView cannot share cross-origin cookies, and a second API replica
 * would not share the in-process event channel. When the revision changes, the
 * account queries are invalidated and React Query refetches the active ones, so
 * a transaction created on the phone shows up on the desktop without a page
 * refresh.
 */
export function useCrossDeviceSync() {
  const auth = useSelector((state: RootState) => state.auth);
  const user = auth.user;
  const queryClient = useQueryClient();
  const previous = useRef<string | null>(null);

  const { data } = useQuery({
    queryKey: ["sync", "revision"],
    queryFn: async () => {
      const { data } = await api.get<{ revision: string }>("/sync/revision");
      return data;
    },
    enabled: Boolean(user),
    staleTime: 0,
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
    retry: shouldRetryQuery,
  });

  useEffect(() => {
    if (!data?.revision) return;
    // The first answer is the baseline, not a change.
    if (previous.current === null) {
      previous.current = data.revision;
      return;
    }
    if (previous.current === data.revision) return;
    previous.current = data.revision;

    invalidateAccountQueries(queryClient);
  }, [data?.revision, queryClient]);

  // Browsers get the nudge immediately over the family stream; the revision
  // poll below stays as the native/multi-replica safety net. Both event names
  // only say which caches to invalidate, never carry account data.
  useEffect(() => {
    if (!user || isNativePlatform() || typeof EventSource === "undefined") {
      return;
    }

    const base = (import.meta.env.VITE_API_URL as string | undefined) ?? "/api";
    const source = new EventSource(`${base}/groups/events`, {
      withCredentials: true,
    });
    const onChange = () => invalidateAccountQueries(queryClient);
    source.addEventListener("family", onChange);
    source.addEventListener("data", onChange);

    return () => {
      source.removeEventListener("family", onChange);
      source.removeEventListener("data", onChange);
      source.close();
    };
  }, [queryClient, user]);

  // A WebView that was backgrounded for a while should reconcile on return
  // instead of waiting for the next tick.
  useEffect(() => {
    if (!user) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        queryClient.invalidateQueries({ queryKey: ["sync", "revision"] });
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [queryClient, user]);
}
