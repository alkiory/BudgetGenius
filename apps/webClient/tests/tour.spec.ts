/**
 * @file tour.spec.ts
 *
 * Regression net for the driver.js product tour on the dashboard.
 *
 * Three bugs this pins:
 *
 *  1. **Scheduling.** The wizard flag used to be consumed before the 700 ms
 *     launch delay. Any re-render (settings resolving, dashboard queries
 *     landing) cleared the timer, the next pass saw "no flag / first visit"
 *     and silently stamped the build version without ever showing the tour.
 *     The new-user test waits for the popover after the dashboard settles.
 *
 *  2. **Language.** i18n starts in the detected browser language and switches
 *     to the saved locale once `/user-settings` resolves. The tour used to be
 *     built with the pre-switch language. The locale test forces an English
 *     browser + Spanish settings and asserts the Spanish copy.
 *
 *  3. **Build-change notice.** Existing users get a two-step "what's new"
 *     tour once per `__APP_VERSION__`, and the release step must offer a real
 *     changelog link that opens in a new tab.
 *
 * RUN. `pnpm --filter frontend-web test -- --project=app tests/tour.spec.ts`
 */

import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

// The dev server stamps the root release version plus `-dev` (see
// vite.config.ts). Seeding that value keeps the build-change tour out of the
// Finny interaction tests below.
const ROOT_VERSION = (
  JSON.parse(
    readFileSync(new URL("../../../package.json", import.meta.url), "utf8"),
  ) as { version: string }
).version;
const CURRENT_APP_VERSION = `${ROOT_VERSION}-dev`;

const USER_PROFILE_PAYLOAD = {
  id: 42,
  name: "Sergio",
  surname: "Campbell",
  email: "sergio@example.com",
  authProvider: "email",
  role: "user",
  isPremium: false,
} as const;

const TOUR_VERSION_KEY = "budgetgenius:last-tour-version";
const ONBOARDING_FLAG_KEY = "budgetgenius:onboarding-just-finished";
const FINNY_VISIBILITY_KEY = "bg_finny_visibility";

/**
 * Seeds tokens and the pre-existing tour state once per browser session.
 * `addInitScript` runs on every navigation, so a reload after the tour must
 * not wipe the version the tour just stamped.
 */
async function seedTourState(
  page: Page,
  options: {
    seenVersion?: string | null;
    pendingOnboarding?: boolean;
    finnyVisibility?: "open" | "minimized" | "hidden";
    launcherOffset?: { right: number; bottom: number };
  } = {},
): Promise<void> {
  await page.addInitScript(
    ({
      seenVersion,
      pendingOnboarding,
      finnyVisibility,
      launcherOffset,
      versionKey,
      onboardingKey,
      finnyVisibilityKey,
      launcherPositionKey,
    }) => {
      try {
        localStorage.setItem("accessToken", "tour-mock-token");
        localStorage.setItem("refreshToken", "tour-mock-refresh");
        if (sessionStorage.getItem("tour-test-seeded") === "1") return;
        localStorage.removeItem(versionKey);
        if (seenVersion) localStorage.setItem(versionKey, seenVersion);
        if (pendingOnboarding) sessionStorage.setItem(onboardingKey, "1");
        if (finnyVisibility) {
          localStorage.setItem(
            finnyVisibilityKey,
            JSON.stringify(finnyVisibility),
          );
        }
        if (launcherOffset) {
          localStorage.setItem(
            launcherPositionKey,
            JSON.stringify(launcherOffset),
          );
        }
        sessionStorage.setItem("tour-test-seeded", "1");
      } catch {
        // Storage blocked: the spec fails on the assertions, not here.
      }
    },
    {
      seenVersion: options.seenVersion ?? null,
      pendingOnboarding: Boolean(options.pendingOnboarding),
      finnyVisibility: options.finnyVisibility ?? null,
      launcherOffset: options.launcherOffset ?? null,
      versionKey: TOUR_VERSION_KEY,
      onboardingKey: ONBOARDING_FLAG_KEY,
      finnyVisibilityKey: FINNY_VISIBILITY_KEY,
      launcherPositionKey: "bg_finny_launcher_position",
    },
  );
}

async function mockApi(
  page: Page,
  options: { locale?: "en-US" | "es-CO" } = {},
): Promise<void> {
  // Abort every API call this spec does not mock. The dev server proxy would
  // otherwise hold connections open until the API connects/times out, and
  // those pending requests can delay the tour's lazy driver.js chunks.
  await page.route("**/api/**", (route) => route.abort());

  await page.route("**/api/auth/verify", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ isValid: true, user: { userId: 42 } }),
    });
  });

  await page.route("**/api/user/profile", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(USER_PROFILE_PAYLOAD),
    });
  });

  await page.route("**/api/user-settings**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        timezone: "America/Bogota",
        currency: "USD",
        locale: options.locale ?? "en-US",
        hasCompletedOnboarding: true,
      }),
    });
  });

  // Nested paths: a trailing `**` inside a segment does not cross `/` in
  // Playwright globs, so match the whole subtree with a RegExp.
  await page.route(/\/api\/dashboard\//, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        balance: 4820.4,
        income: 3200,
        expenses: 1379.6,
        period: new Date().toISOString(),
      }),
    });
  });

  await page.route(/\/api\/expense-categories/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        total: 0,
        byCategory: [],
        largest: null,
        period: new Date().toISOString(),
      }),
    });
  });

  await page.route(/\/api\/transactions/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        transactions: [],
        aggregate: { income: 0, expense: 0, net: 0 },
      }),
    });
  });

  await page.route(/\/api\/budgets/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([]),
    });
  });

  await page.route(/\/api\/saving-goals/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([]),
    });
  });
}

function popover(page: Page) {
  return page.locator(".driver-popover.bg-tour");
}

test.describe("Dashboard product tour", () => {
  test("new user sees the full tour once, even after the dashboard re-renders", async ({
    page,
  }) => {
    await seedTourState(page, { pendingOnboarding: true });
    await mockApi(page);

    await page.goto("/app/dashboard");
    await expect(page).toHaveURL(/\/app\/dashboard$/);

    const tour = popover(page);
    const title = tour.locator(".driver-popover-title");

    // The 700 ms scheduling window plus settings/query re-renders.
    await expect(title).toHaveText("You're all set", { timeout: 10_000 });
    // welcome + sidebar + five core pages + quick add + Finny + release.
    // There is no "Modules" step since b7573f1: the old static Modules page
    // became a backoffice-authored catalogue with dynamic nav keys.
    await expect(tour.locator(".driver-popover-progress-text")).toHaveText(
      "1 of 10",
    );

    await tour.getByRole("button", { name: "Next" }).click();
    await expect(title).toHaveText("Every area, one click away");

    // Every page is explained on its own step.
    for (const page of [
      "Dashboard",
      "Transactions",
      "Budgets",
      "Reports",
      "Income",
    ]) {
      await tour.getByRole("button", { name: "Next" }).click();
      await expect(title).toHaveText(page);
    }

    await tour.getByRole("button", { name: "Next" }).click();
    await expect(title).toHaveText("Log your first transaction");
    await tour.getByRole("button", { name: "Next" }).click();
    await expect(title).toHaveText("Meet Finny");
    await tour.getByRole("button", { name: "Next" }).click();
    await expect(title).toHaveText("Release notes live here");

    // The release step offers a real way into the changelog.
    await expect(
      tour.getByRole("link", { name: /changelog/i }),
    ).toHaveAttribute("target", "_blank");

    await tour.getByRole("button", { name: "Got it" }).click();
    await expect(tour).toHaveCount(0);

    const stored = await page.evaluate(
      (key) => ({
        version: localStorage.getItem(key),
        onboarding: sessionStorage.getItem(
          "budgetgenius:onboarding-just-finished",
        ),
      }),
      TOUR_VERSION_KEY,
    );
    const badge = page.locator('[data-tour="version-badge"]');
    expect(stored.version).toBe(
      (await badge.innerText()).trim().replace(/^v/, ""),
    );
    expect(stored.onboarding).toBeNull();

    // The tour tells users to open the changelog from the badge, so the
    // badge itself must be a real new-tab link.
    const badgeLink = badge.getByRole("link");
    const badgeHref = await badgeLink.getAttribute("href");
    expect(badgeHref).not.toBeNull();
    expect(new URL(badgeHref!, page.url()).pathname).toBe("/changelog");
    await expect(badgeLink).toHaveAttribute("target", "_blank");
  });

  test("hidden Finny is revealed for the Meet Finny step without changing the saved preference", async ({
    page,
  }) => {
    await seedTourState(page, {
      pendingOnboarding: true,
      finnyVisibility: "hidden",
    });
    await mockApi(page);

    await page.goto("/app/dashboard");
    const tour = popover(page);
    const title = tour.locator(".driver-popover-title");

    await expect(title).toHaveText("You're all set", { timeout: 10_000 });
    // The Finny step is still part of the tour, not silently filtered out.
    await expect(tour.locator(".driver-popover-progress-text")).toHaveText(
      "1 of 10",
    );

    await tour.getByRole("button", { name: "Next" }).click();
    await expect(title).toHaveText("Every area, one click away");

    for (const pageName of [
      "Dashboard",
      "Transactions",
      "Budgets",
      "Reports",
      "Income",
    ]) {
      await tour.getByRole("button", { name: "Next" }).click();
      await expect(title).toHaveText(pageName);
    }

    await tour.getByRole("button", { name: "Next" }).click();
    await expect(title).toHaveText("Log your first transaction");
    await tour.getByRole("button", { name: "Next" }).click();
    await expect(title).toHaveText("Meet Finny");
    await expect(page.locator('[data-tour="finny"]')).toBeVisible();

    await tour.getByRole("button", { name: "Next" }).click();
    await expect(title).toHaveText("Release notes live here");
    await tour.getByRole("button", { name: "Got it" }).click();
    await expect(tour).toHaveCount(0);

    // The tour hid Finny again but never wrote over the stored preference.
    await expect(page.locator('[data-tour="finny"]')).toHaveCount(0);
    const stored = await page.evaluate(
      (key) => localStorage.getItem(key),
      FINNY_VISIBILITY_KEY,
    );
    expect(stored).toBe(JSON.stringify("hidden"));

    // The preference survives a reload: Finny stays hidden on this device.
    await page.reload();
    await expect(page.locator('[data-tour="finny"]')).toHaveCount(0);
  });

  test("build change shows what's new, opens the changelog in a new tab and never repeats", async ({
    page,
  }) => {
    await seedTourState(page, { seenVersion: "0.0.1" });
    await mockApi(page);

    await page.goto("/app/dashboard");
    const tour = popover(page);
    const title = tour.locator(".driver-popover-title");

    await expect(title).toContainText("What's new in v", { timeout: 10_000 });
    await expect(tour.locator(".driver-popover-progress-text")).toHaveText(
      "1 of 2",
    );

    await tour.getByRole("button", { name: "Next" }).click();
    await expect(title).toHaveText("See the full changelog");

    const changelog = tour.getByRole("link", {
      name: /open the full changelog/i,
    });
    await expect(changelog).toHaveAttribute("target", "_blank");
    const changelogHref = await changelog.getAttribute("href");
    expect(changelogHref).not.toBeNull();
    expect(new URL(changelogHref!, page.url()).pathname).toBe("/changelog");

    const [popup] = await Promise.all([
      page.waitForEvent("popup"),
      changelog.click(),
    ]);
    await popup.waitForLoadState("domcontentloaded");
    expect(new URL(popup.url()).pathname).toBe("/changelog");
    await popup.close();

    await tour.getByRole("button", { name: "Got it" }).click();
    await expect(tour).toHaveCount(0);

    // The build is stamped; a reload must stay quiet. The init script only
    // seeds once per browser session, so this reads the tour's own value.
    await page.reload();
    await page.waitForTimeout(1500);
    await expect(page.locator(".driver-popover")).toHaveCount(0);
  });

  test("saved Spanish locale drives the tour copy on an English browser", async ({
    page,
  }) => {
    await seedTourState(page, { pendingOnboarding: true });
    await mockApi(page, { locale: "es-CO" });

    await page.goto("/app/dashboard");
    const tour = popover(page);

    // Browser is en-US (playwright config); settings resolve to es-CO. The
    // tour must read the post-switch translations, not the initial ones.
    await expect(tour.locator(".driver-popover-title")).toHaveText(
      "Todo listo",
      { timeout: 10_000 },
    );
    await expect(tour.locator(".driver-popover-progress-text")).toHaveText(
      "1 de 10",
    );
    await expect(tour.getByRole("button", { name: "Siguiente" })).toBeVisible();
  });
});

test.describe("Finny control", () => {
  test("hides from the panel, survives a reload and returns from the header", async ({
    page,
  }) => {
    await seedTourState(page, {
      seenVersion: CURRENT_APP_VERSION,
      // Clear the TanStack Query Devtools button parked in the bottom-right.
      launcherOffset: { right: 120, bottom: 120 },
    });
    await mockApi(page);

    await page.goto("/app/dashboard");
    const launcher = page.locator('[data-tour="finny"]');
    const dialog = page.getByRole("dialog", { name: "Finny" });
    const summon = page.getByRole("button", { name: "Call Finny" });

    await expect(launcher).toBeVisible();
    await launcher.click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("textbox")).toBeFocused();

    // Hiding is not minimizing: the panel and launcher disappear, while the
    // question already typed in the composer survives for the next summon.
    await dialog.getByRole("textbox").fill("Keep this question");
    await dialog.getByRole("button", { name: "Hide Finny" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(launcher).toHaveCount(0);
    await expect(summon).toBeVisible();

    await summon.click();
    await expect(launcher).toBeVisible();
    await expect(launcher).toBeFocused();
    // Wait for the short wake animation before asking her to open the panel.
    await expect(launcher.locator('svg[data-state="resting"]')).toBeVisible();

    await launcher.click();
    await expect(dialog).toBeVisible();
    // Hiding/unhiding does not reset the chat in this session.
    await expect(dialog.getByRole("textbox")).toHaveValue("Keep this question");

    // The saved preference, not the in-memory question, is what survives a
    // reload. Hide again before reloading and check the header hand-off.
    await dialog.getByRole("button", { name: "Hide Finny" }).click();
    await expect(summon).toBeVisible();
    await page.reload();
    await expect(launcher).toHaveCount(0);
    await expect(summon).toBeVisible();

    await summon.click();
    await expect(launcher).toBeVisible();
    await expect(launcher.locator('svg[data-state="resting"]')).toBeVisible();

    // The panel's X folds the chat back into the launcher; only the explicit
    // Hide action removes the launcher from the page.
    await launcher.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Collapse Finny" }).click();
    await expect(launcher).toBeVisible();
    await expect(summon).toHaveCount(0);
  });

  test("shows one insight bubble after the delay and silences it on open", async ({
    page,
  }) => {
    await page.clock.install();
    await seedTourState(page, {
      seenVersion: CURRENT_APP_VERSION,
      launcherOffset: { right: 120, bottom: 120 },
    });
    await mockApi(page);

    await page.goto("/app/dashboard");
    const launcher = page.locator('[data-tour="finny"]');
    const bubble = page.getByTestId("finny-insight-bubble");
    const dialog = page.getByRole("dialog", { name: "Finny" });

    await expect(launcher).toBeVisible();
    await page.clock.fastForward(9_000);
    await expect(bubble).toHaveCount(0);

    await page.clock.fastForward(2_000);
    await expect(bubble).toBeVisible();
    await expect(bubble).toHaveCount(1);

    // Reading it pauses the exit timer; leaving resumes a fresh window.
    await bubble.hover();
    await page.clock.fastForward(10_000);
    await expect(bubble).toBeVisible();
    await page.mouse.move(0, 0);
    await page.clock.fastForward(8_000);
    await expect(bubble).toHaveCount(0);

    // Later it returns for one reading window, not as a permanent card.
    await page.clock.fastForward(18_000);
    await expect(bubble).toBeVisible();
    await page.clock.fastForward(8_000);
    await expect(bubble).toHaveCount(0);

    // It rests between cycles instead of living permanently on screen.
    await page.clock.fastForward(8_000);
    await expect(bubble).toHaveCount(0);

    // A later cycle still offers exactly one bubble; clicking it opens the chat.
    await page.clock.fastForward(18_000);
    await expect(bubble).toBeVisible();

    await bubble.click();
    await page.clock.fastForward(600);
    await expect(dialog).toBeVisible();
    await expect(bubble).toHaveCount(0);

    // With the chat open, the bubble is not scheduled behind it.
    await page.clock.fastForward(20_000);
    await expect(bubble).toHaveCount(0);
  });

  test("mobile hides from the sheet and keeps the 320px header usable", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await seedTourState(page, {
      seenVersion: CURRENT_APP_VERSION,
      finnyVisibility: "hidden",
      launcherOffset: { right: 120, bottom: 120 },
    });
    await mockApi(page);

    await page.goto("/app/dashboard");
    const summon = page.getByRole("button", { name: "Call Finny" });
    const launcher = page.locator('[data-tour="finny"]');
    const dialog = page.locator("aside.finny-rail");

    await expect(summon).toBeVisible();
    const summonBox = await summon.boundingBox();
    const profileBox = await page.locator("#user-menu-button").boundingBox();
    expect(summonBox).not.toBeNull();
    expect(profileBox).not.toBeNull();
    expect(summonBox!.x + summonBox!.width).toBeLessThanOrEqual(profileBox!.x);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBeLessThanOrEqual(0);

    await summon.click();
    await expect(launcher).toBeVisible();
    await expect(launcher.locator('svg[data-state="resting"]')).toBeVisible();
    await launcher.click();
    await expect(dialog).toBeVisible();

    await dialog.getByRole("button", { name: "Hide Finny" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(launcher).toHaveCount(0);
    await expect(summon).toBeVisible();
  });

  test("reduced motion skips the wake animation and still opens the panel", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await seedTourState(page, {
      seenVersion: CURRENT_APP_VERSION,
      finnyVisibility: "hidden",
      launcherOffset: { right: 120, bottom: 120 },
    });
    await mockApi(page);

    await page.goto("/app/dashboard");
    const summon = page.getByRole("button", { name: "Call Finny" });
    const launcher = page.locator('[data-tour="finny"]');
    const dialog = page.getByRole("dialog", { name: "Finny" });

    await expect(summon).toBeVisible();
    await summon.click();
    await expect(launcher).toBeVisible();
    await expect(launcher).toBeFocused();
    expect(
      await launcher.evaluate((element) =>
        element.classList.contains("animate-finny-wake"),
      ),
    ).toBe(false);

    await launcher.click();
    await expect(dialog).toBeVisible();
  });
});

test.describe("Shared app chrome", () => {
  test("authenticated 404 renders without the Finny provider", async ({
    page,
  }) => {
    await seedTourState(page, { seenVersion: CURRENT_APP_VERSION });
    await mockApi(page);

    await page.goto("/this-route-does-not-exist");

    await expect(
      page.getByRole("heading", { name: "Page not found" }),
    ).toBeVisible();
    // The dashboard header is shared with the 404 page, which lives outside
    // MainLayout (and therefore outside FinnyVisibilityProvider).
    await expect(page.locator("#user-menu-button")).toBeVisible();
    await expect(page.getByRole("button", { name: "Call Finny" })).toHaveCount(
      0,
    );
  });
});
