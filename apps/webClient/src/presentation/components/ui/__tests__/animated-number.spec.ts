import { describe, expect, it, vi } from "vitest";
import { countFrom, type Scheduler } from "../animated-number";

/**
 * The app's Vitest environment is `node` (no jsdom, no testing-library), so
 * these specs drive the exact engine `AnimatedNumber` uses instead of mounting
 * React. The component passes `displayed.current` as `from`; the engine is what
 * decides where a count starts and whether it runs at all.
 */
function fakeClock() {
  let time = 0;
  let pending: Array<(now: number) => boolean> = [];

  const scheduler: Scheduler = {
    now: () => time,
    schedule(tick) {
      pending.push(tick);
      return () => {
        pending = pending.filter((candidate) => candidate !== tick);
      };
    },
  };

  return {
    scheduler,
    /** Advances the clock and runs one frame, keeping ticks that asked for more. */
    frame(ms: number) {
      time += ms;
      const due = pending;
      pending = [];
      for (const tick of due) {
        if (tick(time)) pending.push(tick);
      }
    },
    pending: () => pending.length,
  };
}

describe("countFrom", () => {
  it("counts from the value already on screen, never from zero", () => {
    const clock = fakeClock();
    const seen: number[] = [];

    countFrom(100, 300, {
      duration: 900,
      onValue: (value) => seen.push(value),
      scheduler: clock.scheduler,
    });

    clock.frame(16);

    const firstFrame = seen.at(-1) as number;
    // Started at 100 (the displayed value), not at 0: a fresh count from zero
    // would be around 10 after 16 ms.
    expect(firstFrame).toBeGreaterThan(100);
    expect(firstFrame).toBeLessThan(130);
    expect(seen.every((value) => value >= 100)).toBe(true);

    clock.frame(884);

    expect(seen.at(-1)).toBe(300);
    expect(clock.pending()).toBe(0);
  });

  it("resumes a retargeted count from what the user is seeing", () => {
    const clock = fakeClock();
    let shown = 0;

    const cancelFirst = countFrom(0, 100, {
      duration: 900,
      onValue: (value) => {
        shown = value;
      },
      scheduler: clock.scheduler,
    });

    clock.frame(450);
    const midway = shown;
    expect(midway).toBeGreaterThan(0);
    expect(midway).toBeLessThan(100);

    cancelFirst();

    // The component's effect reads `displayed.current` as the new `from`.
    countFrom(midway, 300, {
      duration: 900,
      onValue: (value) => {
        shown = value;
      },
      scheduler: clock.scheduler,
    });

    clock.frame(16);

    expect(shown).toBeGreaterThan(midway);
    expect(shown).toBeLessThan(300);
  });

  it("renders the final value at once and schedules nothing with reduced motion", () => {
    const clock = fakeClock();
    const onValue = vi.fn();

    const cancel = countFrom(0, 250, {
      duration: 900,
      reducedMotion: true,
      onValue,
      scheduler: clock.scheduler,
    });

    expect(onValue).toHaveBeenCalledTimes(1);
    expect(onValue).toHaveBeenCalledWith(250);
    expect(clock.pending()).toBe(0);

    cancel();
  });

  it("does not animate a value that did not change", () => {
    const clock = fakeClock();
    const onValue = vi.fn();

    countFrom(42, 42, {
      onValue,
      scheduler: clock.scheduler,
    });

    expect(onValue).toHaveBeenCalledWith(42);
    expect(clock.pending()).toBe(0);
  });
});
