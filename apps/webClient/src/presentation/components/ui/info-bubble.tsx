import { Info } from "@presentation/components/ui/animated-icons";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

const VIEWPORT_MARGIN = 12;
const MAX_PANEL_WIDTH = 288;
const TRIGGER_GAP = 8;

export function computeInfoBubblePosition(
  rect: Pick<DOMRect, "left" | "bottom">,
  viewportWidth: number,
): { top: number; left: number; width: number } {
  const width = Math.min(
    MAX_PANEL_WIDTH,
    Math.max(200, viewportWidth - VIEWPORT_MARGIN * 2),
  );
  const maxLeft = Math.max(
    VIEWPORT_MARGIN,
    viewportWidth - width - VIEWPORT_MARGIN,
  );
  const left = Math.min(Math.max(rect.left, VIEWPORT_MARGIN), maxLeft);
  const top = rect.bottom + TRIGGER_GAP;
  return { top, left, width };
}

/**
 * A short explanation that is actually reachable on a touch screen.
 *
 * A `title` attribute only appears with a mouse, so the older hint left tablet
 * and phone users with an icon that did nothing. This opens on hover, on
 * Enter/Space and on tap/click, stays open when clicked/tapped until the user
 * clicks outside or presses Escape, and portals to `document.body` with
 * viewport-clamped coordinates so it never clips or overflows a 320 px screen.
 */
export function InfoBubble({
  label,
  triggerLabel,
  children,
}: {
  /** Accessible name of the panel itself. */
  label: string;
  /** Accessible name of the icon button that opens it. */
  triggerLabel: string;
  children: ReactNode;
}) {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);
  const rootRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLSpanElement>(null);
  const panelId = useId();

  const open = hovered || pinned;

  const updatePosition = useCallback(() => {
    const button = buttonRef.current;
    if (!button) return;
    setCoords(
      computeInfoBubblePosition(
        button.getBoundingClientRect(),
        window.innerWidth,
      ),
    );
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const closeAll = () => {
      setPinned(false);
      setHovered(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      closeAll();
      buttonRef.current?.focus();
    };
    // A pointer anywhere outside both the trigger and the portaled panel
    // dismisses it; `pointerdown` covers touch as well as mouse.
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (
        target &&
        !rootRef.current?.contains(target) &&
        !panelRef.current?.contains(target)
      ) {
        closeAll();
      }
    };

    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open, updatePosition]);

  return (
    <span
      ref={rootRef}
      className="relative inline-flex shrink-0 align-middle"
      onPointerEnter={(event) => {
        // Hover is a mouse affordance; touch fires enter on tap and would
        // conflict with the click toggle.
        if (event.pointerType === "mouse") setHovered(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") setHovered(false);
      }}
      onBlur={(event) => {
        const next = event.relatedTarget as Node | null;
        if (
          !event.currentTarget.contains(next) &&
          !panelRef.current?.contains(next)
        ) {
          setHovered(false);
          setPinned(false);
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label={triggerLabel}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setPinned((previous) => !previous)}
        className="inline-flex h-5 w-5 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-500/10 hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 dark:text-slate-500 dark:hover:text-slate-300"
      >
        <Info className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      {open &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <span
            ref={panelRef}
            id={panelId}
            role="dialog"
            aria-label={label}
            style={{
              position: "fixed",
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: `${coords.width}px`,
            }}
            onPointerEnter={(event) => {
              if (event.pointerType === "mouse") setHovered(true);
            }}
            onPointerLeave={(event) => {
              if (event.pointerType === "mouse") setHovered(false);
            }}
            onBlur={(event) => {
              const next = event.relatedTarget as Node | null;
              if (
                !rootRef.current?.contains(next) &&
                !event.currentTarget.contains(next)
              ) {
                setHovered(false);
                setPinned(false);
              }
            }}
            className="z-50 block rounded-xl border border-slate-200/80 bg-white/95 p-3 text-left text-xs leading-relaxed text-slate-600 shadow-xl backdrop-blur dark:border-white/10 dark:bg-[#0b1424]/95 dark:text-slate-300"
          >
            {children}
          </span>,
          document.body,
        )}
    </span>
  );
}
