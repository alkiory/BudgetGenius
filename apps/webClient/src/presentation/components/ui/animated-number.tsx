import { useEffect, useRef, useState } from "react";

/**
 * A number that counts to its value instead of appearing.
 *
 * It is the same idea as the landing module, but owned by the app so every
 * surface that shows money or totals behaves the same way: dashboard, reports,
 * income, payments, budgets and the backoffice.
 *
 * - Counts from the value already on screen (zero only on mount), so a figure
 *   that changes after a mutation travels to its new value instead of being
 *   repainted by a refetch.
 * - Every instance shares one `requestAnimationFrame` loop: a table with fifty
 *   amounts still runs a single frame callback, not fifty.
 * - `prefers-reduced-motion` renders the value directly.
 * - `format` receives the in-between value; the parent keeps owning currency,
 *   locale and rounding.
 */

type Tick = (now: number) => boolean;

export interface Scheduler {
  /** Current time, from the same clock as the timestamps passed to a tick. */
  now(): number;
  /** Runs `tick` every frame until it returns false; returns a cancel. */
  schedule(tick: Tick): () => void;
}

/**
 * One frame loop for every animated number on the page. A tick returning
 * `false` leaves the loop; the loop stops when no tick is left.
 */
const sharedScheduler: Scheduler = (() => {
  const ticks = new Set<Tick>();
  let handle = 0;

  const pump = (time: number) => {
    handle = 0;
    for (const tick of [...ticks]) {
      if (!tick(time)) ticks.delete(tick);
    }
    // A tick may have subscribed while this frame ran (and already queued the
    // next frame); only queue one if nobody did.
    if (ticks.size > 0 && handle === 0) {
      handle = requestAnimationFrame(pump);
    }
  };

  return {
    now: () => performance.now(),
    schedule(tick) {
      ticks.add(tick);
      if (handle === 0) handle = requestAnimationFrame(pump);

      return () => {
        ticks.delete(tick);
        if (ticks.size === 0 && handle !== 0) {
          cancelAnimationFrame(handle);
          handle = 0;
        }
      };
    },
  };
})();

export interface CountOptions {
  duration?: number;
  reducedMotion?: boolean;
  onValue: (value: number) => void;
  /** Test seam: the component uses the shared, batched frame loop. */
  scheduler?: Scheduler;
}

/**
 * Counts `from` → `to` and reports every intermediate value.
 *
 * `from` is the value the number is currently showing, never an assumed zero,
 * which is what makes a refetched total continue from what the user saw.
 * Returns a cancel function; reduced motion (or an unchanged value) reports
 * the final value immediately without scheduling a frame.
 */
export function countFrom(
  from: number,
  to: number,
  {
    duration = 900,
    reducedMotion = false,
    onValue,
    scheduler = sharedScheduler,
  }: CountOptions,
): () => void {
  if (from === to || duration <= 0 || reducedMotion) {
    onValue(to);
    return () => {};
  }

  const began = scheduler.now();

  return scheduler.schedule((now) => {
    const progress = Math.min(1, Math.max(0, (now - began) / duration));
    // Ease-out cubic: fast first, settles softly on the exact figure.
    const value =
      progress >= 1 ? to : from + (to - from) * (1 - Math.pow(1 - progress, 3));

    onValue(value);
    return progress < 1;
  });
}

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function AnimatedNumber({
  value,
  format,
  duration = 900,
  className,
}: {
  value: number;
  format: (value: number) => string;
  duration?: number;
  className?: string;
}) {
  const [display, setDisplay] = useState(0);
  const displayed = useRef(0);

  useEffect(() => {
    if (!Number.isFinite(value)) return;

    return countFrom(displayed.current, value, {
      duration,
      reducedMotion: prefersReducedMotion(),
      onValue: (next) => {
        displayed.current = next;
        setDisplay(next);
      },
    });
  }, [value, duration]);

  return <span className={className}>{format(display)}</span>;
}
