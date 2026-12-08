import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type FinnyVisibility = "open" | "minimized" | "hidden";

export const FINNY_VISIBILITY_STORAGE_KEY = "bg_finny_visibility";
export const DEFAULT_FINNY_VISIBILITY: FinnyVisibility = "minimized";

type FinnyVisibilityStorage = Pick<Storage, "getItem" | "setItem">;

/** JSON is used so a corrupt/legacy value is distinguishable from a state. */
export function parseFinnyVisibility(raw: string | null): FinnyVisibility {
  if (!raw) return DEFAULT_FINNY_VISIBILITY;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed === "open" || parsed === "minimized" || parsed === "hidden"
      ? parsed
      : DEFAULT_FINNY_VISIBILITY;
  } catch {
    return DEFAULT_FINNY_VISIBILITY;
  }
}

export function readFinnyVisibility(
  storage: FinnyVisibilityStorage,
): FinnyVisibility {
  try {
    return parseFinnyVisibility(storage.getItem(FINNY_VISIBILITY_STORAGE_KEY));
  } catch {
    return DEFAULT_FINNY_VISIBILITY;
  }
}

export function writeFinnyVisibility(
  storage: FinnyVisibilityStorage,
  visibility: FinnyVisibility,
): void {
  try {
    storage.setItem(FINNY_VISIBILITY_STORAGE_KEY, JSON.stringify(visibility));
  } catch {
    // Storage unavailable: the preference simply does not survive a reload.
  }
}

/** Some browsers throw on the localStorage getter itself (blocked storage). */
function browserStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

interface FinnyVisibilityContextValue {
  visibility: FinnyVisibility;
  setVisibility: (
    next: FinnyVisibility,
    options?: { persist?: boolean },
  ) => void;
  open: () => void;
  minimize: () => void;
  hide: () => void;
  /** Reveal the launcher for the header's "Call Finny" action. */
  summon: () => void;
  /** Bumped by summon so the rail can play the wake animation and focus. */
  wakeNonce: number;
  revealForTour: () => void;
  restoreAfterTour: () => void;
}

const FinnyVisibilityContext = createContext<
  FinnyVisibilityContextValue | undefined
>(undefined);

export function FinnyVisibilityProvider({ children }: { children: ReactNode }) {
  const [visibility, setVisibilityState] = useState<FinnyVisibility>(
    DEFAULT_FINNY_VISIBILITY,
  );
  const [wakeNonce, setWakeNonce] = useState(0);
  const preTourVisibilityRef = useRef<FinnyVisibility | null>(null);

  // Read the saved value before paint. The first render keeps the old default
  // (launcher/avatar), then a stored hidden/open value replaces it without a
  // visible flash. `window` is only read inside this effect.
  useLayoutEffect(() => {
    const storage = browserStorage();
    if (!storage) return;
    setVisibilityState(readFinnyVisibility(storage));
  }, []);

  const setVisibility = useCallback(
    (next: FinnyVisibility, options?: { persist?: boolean }) => {
      setVisibilityState(next);
      if (options?.persist === false) return;
      const storage = browserStorage();
      if (!storage) return;
      writeFinnyVisibility(storage, next);
    },
    [],
  );

  const open = useCallback(() => setVisibility("open"), [setVisibility]);
  const minimize = useCallback(
    () => setVisibility("minimized"),
    [setVisibility],
  );
  const hide = useCallback(() => setVisibility("hidden"), [setVisibility]);
  const summon = useCallback(() => {
    setVisibility("minimized");
    setWakeNonce((current) => current + 1);
  }, [setVisibility]);

  // The tour highlights [data-tour="finny"], which only exists while the
  // launcher is minimized. Reveal it for the step without overwriting the
  // user's saved preference; restore it when the tour closes.
  const revealForTour = useCallback(() => {
    setVisibilityState((current) => {
      if (current === "minimized") return current;
      preTourVisibilityRef.current = current;
      return "minimized";
    });
  }, []);

  const restoreAfterTour = useCallback(() => {
    const previous = preTourVisibilityRef.current;
    if (previous === null) return;
    preTourVisibilityRef.current = null;
    setVisibilityState(previous);
  }, []);

  const value = useMemo(
    () => ({
      visibility,
      setVisibility,
      open,
      minimize,
      hide,
      summon,
      wakeNonce,
      revealForTour,
      restoreAfterTour,
    }),
    [
      visibility,
      setVisibility,
      open,
      minimize,
      hide,
      summon,
      wakeNonce,
      revealForTour,
      restoreAfterTour,
    ],
  );

  return (
    <FinnyVisibilityContext.Provider value={value}>
      {children}
    </FinnyVisibilityContext.Provider>
  );
}

export function useFinnyVisibility() {
  const context = useContext(FinnyVisibilityContext);
  if (context === undefined) {
    throw new Error(
      "useFinnyVisibility must be used within a FinnyVisibilityProvider",
    );
  }
  return context;
}

/**
 * For shared chrome (404/error pages) that can render with or without the app
 * layout. There is no Finny rail there, so the header simply omits her
 * controls instead of crashing the page.
 */
export function useOptionalFinnyVisibility() {
  return useContext(FinnyVisibilityContext);
}
