import { Info } from "@presentation/components/ui/animated-icons";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";

/**
 * A short explanation that is actually reachable on a touch screen.
 *
 * A `title` attribute only appears with a mouse, so the older hint left tablet
 * and phone users with an icon that did nothing. This opens on hover, on
 * Enter/Space and on tap, closes with Escape or a tap outside, and returns
 * focus to the trigger when it closes from the keyboard.
 *
 * The bubble is anchored to the trigger and kept inside a fixed width, so it
 * cannot push the card's layout or overflow a 320 px screen.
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
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;

    const close = () => setOpen(false);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    // A pointer anywhere else dismisses it; `pointerdown` also covers the
    // touch that started outside the bubble.
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close();
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  return (
    <span
      ref={rootRef}
      className="relative inline-flex shrink-0 align-middle"
      onPointerEnter={(event) => {
        // Hover is a mouse affordance; touch fires enter on tap and would
        // open and close the panel in the same gesture.
        if (event.pointerType === "mouse") setOpen(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") setOpen(false);
      }}
      onBlur={(event) => {
        // Keyboard users leave by tabbing out of the trigger or the panel.
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label={triggerLabel}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((previous) => !previous)}
        className="inline-flex h-5 w-5 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-500/10 hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 dark:text-slate-500 dark:hover:text-slate-300"
      >
        <Info className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      {open && (
        <span
          id={panelId}
          role="dialog"
          aria-label={label}
          className="absolute left-0 top-full z-30 mt-2 block w-64 rounded-xl border border-slate-200/80 bg-white/95 p-3 text-left text-xs leading-relaxed text-slate-600 shadow-xl backdrop-blur dark:border-white/10 dark:bg-[#0b1424]/95 dark:text-slate-300 sm:w-72"
        >
          {children}
        </span>
      )}
    </span>
  );
}
