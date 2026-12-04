import { describe, expect, it } from "vitest";
import { pageViewPath } from "../page-view-path";
import { RoutePaths } from "../routes";

const APP = RoutePaths.App;
const AUTH = RoutePaths.Auth;

describe("pageViewPath", () => {
  it("leaves static screens as they are", () => {
    expect(pageViewPath(`${APP}/${RoutePaths.Dashboard}`)).toBe(
      `${APP}/${RoutePaths.Dashboard}`,
    );
    expect(pageViewPath(`${AUTH}/${RoutePaths.Login}`)).toBe(
      `${AUTH}/${RoutePaths.Login}`,
    );
    expect(pageViewPath(RoutePaths.PrivacyPolicy)).toBe(
      RoutePaths.PrivacyPolicy,
    );
  });

  it("normalizes dynamic segments to the route pattern", () => {
    expect(pageViewPath(`${APP}/${RoutePaths.Catalog}/groceries`)).toBe(
      `${APP}/${RoutePaths.Catalog}/:key`,
    );
    expect(pageViewPath(`${APP}/user/42`)).toBe(
      `${APP}/${RoutePaths.UserDetail}`,
    );
    expect(pageViewPath(`${RoutePaths.Join}/invite-123`)).toBe(
      `${RoutePaths.Join}/:code`,
    );
  });

  it("collapses unknown paths to a generic screen", () => {
    expect(pageViewPath("/not-a-real-screen")).toBe("*");
  });
});
