import { describe, expect, it } from "vitest";
import { computeInfoBubblePosition } from "../info-bubble";

describe("computeInfoBubblePosition", () => {
  it("clamps width and left offset inside a 320px viewport", () => {
    const pos = computeInfoBubblePosition({ left: 200, bottom: 120 }, 320);
    expect(pos.left).toBeGreaterThanOrEqual(12);
    expect(pos.width).toBeLessThanOrEqual(320 - 24);
    expect(pos.left + pos.width).toBeLessThanOrEqual(320 - 12);
    expect(pos.top).toBe(128);
  });

  it("aligns with trigger when there is room on desktop", () => {
    const pos = computeInfoBubblePosition({ left: 240, bottom: 100 }, 1280);
    expect(pos.left).toBe(240);
    expect(pos.width).toBe(288);
    expect(pos.top).toBe(108);
  });
});
