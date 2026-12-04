import { useEffect, useRef, useState } from "react";

/**
 * A number that counts to its value instead of appearing.
 *
 * It is the same idea as the landing module, but owned by the app so every
 * surface that shows money or totals behaves the same way: dashboard, reports,
 * income, transactions and the backoffice.
 *
 * - Counts from the previous value on updates and from zero on mount, so the
 *   first paint after a fetch shows the figure moving into place.
 * - `prefers-reduced-motion` renders the value directly.
 * - `format` receives the in-between value; the parent keeps owning currency,
 *   locale and rounding.
 */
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
  const from = useRef(0);

  useEffect(() => {
    const start = from.current;
    from.current = value;

    if (start === value) {
      setDisplay(value);
      return;
    }

    if (
      typeof window === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setDisplay(value);
      return;
    }

    let frame = 0;
    const began = performance.now();

    const tick = (now: number) => {
      const progress = Math.min(1, (now - began) / duration);
      // Ease-out cubic: fast first, settles softly on the exact figure.
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(start + (value - start) * eased);

      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      } else {
        setDisplay(value);
      }
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);

  return <span className={className}>{format(display)}</span>;
}
