/**
 * AnimatedNumber, reimplemented for the landing (10.1 decision).
 *
 * The reference component the ticket mentions does not exist in this repository,
 * and React is not part of the landing, so the behaviour lives here as a DOM
 * helper: ease-out, `tabular-nums` supplied by the stylesheet, and the final
 * value immediately when the visitor prefers reduced motion.
 */

export type AnimatedNumberOptions = {
  from?: number;
  duration?: number;
  format?: (value: number) => string;
};

/** Generation per element, so a new call cancels the previous animation. */
const runs = new WeakMap<HTMLElement, number>();

const defaultFormat = (value: number): string => String(Math.round(value));

export function animateNumber(
  element: HTMLElement,
  to: number,
  options: AnimatedNumberOptions = {},
): void {
  const { from = 0, duration = 800, format = defaultFormat } = options;
  const run = (runs.get(element) ?? 0) + 1;
  runs.set(element, run);

  const reduced = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;

  if (reduced || duration <= 0) {
    element.textContent = format(to);
    return;
  }

  const started = performance.now();

  const frame = (now: number) => {
    if (runs.get(element) !== run) return;

    const progress = Math.min(1, (now - started) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    element.textContent = format(from + (to - from) * eased);

    if (progress < 1) requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}
