import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FinnyAvatar } from "../finny-avatar";

const render = (props: React.ComponentProps<typeof FinnyAvatar>) =>
  renderToStaticMarkup(<FinnyAvatar {...props} />);

describe("FinnyAvatar", () => {
  it("keeps the awake face and blink while she is available", () => {
    const html = render({ mood: "cyan" });

    expect(html).toContain('data-state="awake"');
    expect(html).toContain("finny-eyes");
    expect(html).not.toContain("finny-zzz");
  });

  it("rests the minimized launcher with closed eyes and no sleeping z's", () => {
    const html = render({ mood: "cyan", resting: true });

    expect(html).toContain('data-state="resting"');
    expect(html).not.toContain("finny-eyes");
    expect(html).not.toContain("finny-zzz");
    expect(html).not.toContain("animate-finny-bob");
    expect(html).toContain("animate-finny-sleep");
  });

  it("keeps the unplugged state distinct from a resting Finny", () => {
    const html = render({ mood: "rose", asleep: true });

    expect(html).toContain('data-state="asleep"');
    expect(html).not.toContain("finny-eyes");
    expect(html).toContain("finny-zzz");
    expect(html).toContain("animate-finny-sleep");
  });
});
