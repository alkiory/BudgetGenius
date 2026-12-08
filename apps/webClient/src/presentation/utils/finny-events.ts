/**
 * Finny lives in the app shell, outside the dashboard tree. A surface that
 * wants its help dispatches this event instead of reaching into the rail's
 * state; the rail opens and leaves the question in the composer so the user
 * can review it before sending anything to the provider.
 */
export const FINNY_OPEN_EVENT = "finny:open";

export interface FinnyOpenDetail {
  prompt?: string;
}

export function openFinny(prompt?: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<FinnyOpenDetail>(FINNY_OPEN_EVENT, {
      detail: prompt ? { prompt } : {},
    }),
  );
}
