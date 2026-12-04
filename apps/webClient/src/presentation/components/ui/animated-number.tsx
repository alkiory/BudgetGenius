import { useEffect, useRef, useState } from "react";

/**
 * A number that counts to its value instead of appearing.
 *
 * It is the same idea as the landing module, but owned by the app so every
 * surface that shows money or totals behaves the same way: dashboard, reports,
 * income, payments, budgets and the backoffice.
 *
 * - Counts from the previous displayed value on updates and from zero on
 *   mount, so a figure that changes after a mutation travels to its new value
 *   instead of being repainted by a refetch.
 * - Every instance shares one `requestAnimationFrame` loop: a table with fifty
 *   amounts still runs a single frame callback, not fifty.
 * - `prefers-reduced-motion` renders the value directly.
 * - `format` receives the in-between value; the parent keeps owning currency,
 *   locale and rounding.
 */

type Tick = (now: number) => boolean;

const ticks = new Set<Tick>();
let frame = 0;

function pump(now: number) {
  frame = 0;
  for (const tick of [...ticks]) {
    if (!tick(now)) ticks.delete(tick);
  }
  if (ticks.size > 0) frame = requestAnimationFrame(pump);
}

function schedule(tick: Tick) {
  ticks.add(tick);
  if (!frame) frame = requestAnimationFrame(pump);

  return () => {
    ticks.delete(tick);
    if (ticks.size === 0 && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };
}

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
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

    const from = displayed.current;

    if (from === value || duration <= 0 || prefersReducedMotion()) {
      displayed.current = value;
      setDisplay(value);
      return;
    }

    const began = performance.now();

    return schedule((now) => {
      const progress = Math.min(1, (now - began) / duration);
      // Ease-out cubic: fast first, settles softly on the exact figure.
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = from + (value - from) * eased;

      displayed.current = next;
      setDisplay(next);

      if (progress < 1) return true;

      displayed.current = value;
      setDisplay(value);
      return false;
    });
  }, [value, duration]);

  return (
    <span className={className}>
      {format(Number.isFinite(value) ? display : value)}
    </span>
  );
}
