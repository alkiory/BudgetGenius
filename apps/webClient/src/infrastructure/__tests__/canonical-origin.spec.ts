import { describe, expect, it } from "vitest";
import { resolveCanonicalRedirect } from "../canonical-origin";

const CANONICAL = "https://mykinyuu.alkiory.com";
const LEGACY = ["https://budgetgeniusia.web.app"];

const location = (overrides: Partial<Parameters<typeof resolveCanonicalRedirect>[0]>) => ({
  origin: CANONICAL,
  pathname: "/",
  search: "",
  hash: "",
  ...overrides,
});

describe("resolveCanonicalRedirect", () => {
  it("bounces a legacy host to the canonical origin", () => {
    expect(
      resolveCanonicalRedirect(
        location({ origin: "https://budgetgeniusia.web.app" }),
        CANONICAL,
        LEGACY,
      ),
    ).toBe(`${CANONICAL}/`);
  });

  it("keeps the path, query string and hash", () => {
    expect(
      resolveCanonicalRedirect(
        location({
          origin: "https://budgetgeniusia.web.app",
          pathname: "/join/K7QP2MX4RT",
          search: "?lang=es",
          hash: "#top",
        }),
        CANONICAL,
        LEGACY,
      ),
    ).toBe(`${CANONICAL}/join/K7QP2MX4RT?lang=es#top`);
  });

  it("does nothing on the canonical origin or an unknown host", () => {
    expect(resolveCanonicalRedirect(location({}), CANONICAL, LEGACY)).toBeNull();
    expect(
      resolveCanonicalRedirect(
        location({ origin: "http://localhost:5173" }),
        CANONICAL,
        LEGACY,
      ),
    ).toBeNull();
  });
});
