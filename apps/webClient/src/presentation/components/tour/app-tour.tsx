import { useFinnyVisibility } from "@adapters/hooks/finnyVisibilityContext";
import { useGetSettings } from "@adapters/query/userQuery";
import {
  consumeOnboardingJustFinished,
  hasPendingOnboardingTour,
  markTourVersionSeen,
  readSeenTourVersion,
} from "@presentation/utils/appTour";
import { APP_PATHS, landingHref, RoutePaths } from "@presentation/utils/routes";
import type { DriveStep, PopoverDOM } from "driver.js";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router";

/**
 * First-run product tour (driver.js).
 *
 * New users: the onboarding wizard drops a session flag before redirecting,
 * so the dashboard opens with a guided walk through the sidebar, quick add,
 * Finny and the changelog.
 *
 * Existing users: after every build (`__APP_VERSION__` changes) the first
 * dashboard visit shows a short "what's new" tour instead. Either way the
 * build version is stamped in localStorage, so it never repeats until the
 * next deploy.
 *
 * The tour is deliberately non-blocking: closing it (Esc, backdrop or the
 * X button) counts as seen, and reduced-motion users get no animation.
 */

/** Targets are skipped when off-canvas (mobile sidebar) or missing. */
function isReachable(selector: string): boolean {
  const element = document.querySelector(selector);
  if (!element) return false;
  const rect = element.getBoundingClientRect();
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    rect.right > 0 &&
    rect.left < window.innerWidth
  );
}

/**
 * Adds a real link to the popover. A tour step can point at a UI element but
 * cannot click it for the user; release notes need an actual anchor that
 * opens the changelog in a new tab (and works with middle-click / keyboard).
 */
function withChangelogLink(step: DriveStep, label: string): DriveStep {
  return {
    ...step,
    popover: {
      ...step.popover,
      onPopoverRender: (popover: PopoverDOM) => {
        // Popover re-renders (resize, theme changes) must not stack copies.
        popover.description.querySelector(".bg-tour__changelog-link")?.remove();
        const link = document.createElement("a");
        link.className = "bg-tour__changelog-link";
        link.href = landingHref(RoutePaths.Changelog);
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = label;
        popover.description.appendChild(link);
      },
    },
  };
}

export function AppTour() {
  const { t, i18n } = useTranslation();
  const { revealForTour, restoreAfterTour } = useFinnyVisibility();
  const { data: settings, isLoading } = useGetSettings();
  const { pathname } = useLocation();
  const launched = useRef(false);
  const scheduled = useRef(false);
  const timerRef = useRef<number | null>(null);
  // i18n starts in the detected language and switches to the saved locale
  // once settings resolve. Reading `t` from a ref at launch time keeps the
  // tour in the same language as the dashboard it highlights.
  const tRef = useRef(t);
  const langRef = useRef(i18n.language);

  const hasCompletedOnboarding = settings?.hasCompletedOnboarding === true;

  useEffect(() => {
    tRef.current = t;
  }, [t]);

  useEffect(() => {
    langRef.current = i18n.language;
  }, [i18n.language]);

  // The effect below must schedule at most once per mount: consuming the
  // wizard flag early meant any re-render cleared the pending timer and the
  // next pass saw "no flag, first visit" — silently stamping the build and
  // never showing the tour. The decision is now latched and the timer is
  // only cancelled on unmount.
  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
        // StrictMode's mount → cleanup → mount cycle (and any real
        // unmount before the delay elapses) must be able to schedule
        // again; the wizard flag is still untouched at this point.
        scheduled.current = false;
      }
    };
  }, []);

  useEffect(() => {
    if (launched.current || scheduled.current) return;
    if (isLoading || !hasCompletedOnboarding) return;
    if (pathname !== APP_PATHS.dashboard) return;

    const isNewUser = hasPendingOnboardingTour();
    // Existing users (including a browser with nothing stored, e.g. the
    // first rollout of this feature or a new device) get the release
    // notice once per build. Users coming straight from the wizard get
    // the full product tour instead, which stamps the same version.
    if (!isNewUser && readSeenTourVersion() === __APP_VERSION__) {
      scheduled.current = true;
      return;
    }

    scheduled.current = true;
    const finish = () => markTourVersionSeen(__APP_VERSION__);

    // Let the dashboard paint its chrome and the Finny portal before
    // measuring any target.
    timerRef.current = window.setTimeout(async () => {
      timerRef.current = null;
      if (launched.current) return;
      if (window.location.pathname !== APP_PATHS.dashboard) {
        // The user moved on before the tour could start; retry the next
        // time the dashboard opens instead of marking the build as seen.
        scheduled.current = false;
        return;
      }
      launched.current = true;
      const tr = tRef.current;

      // driver.js and the release notes are ~65 KB gzipped together. The
      // component itself stays tiny and renders null, so the tour loads only
      // when it is actually about to open.
      let driver: typeof import("driver.js").driver;
      let latestRelease:
        | typeof import("@presentation/data/changelog")["changelog"][number]
        | undefined;
      try {
        const [driverModule, changelogModule] = await Promise.all([
          import("driver.js"),
          import("@presentation/data/changelog"),
        ]);
        await import("driver.js/dist/driver.css");
        driver = driverModule.driver;
        latestRelease = changelogModule.changelog[0];
      } catch {
        // A failed chunk fetch must not mark this release as seen: leave the
        // flags untouched so the next dashboard visit tries again.
        launched.current = false;
        scheduled.current = false;
        return;
      }
      if (isNewUser) consumeOnboardingJustFinished();

      const steps: DriveStep[] = isNewUser
        ? [
            {
              popover: {
                title: tr("tour.onboarding.welcomeTitle"),
                description: tr("tour.onboarding.welcomeBody"),
              },
            },
            {
              element: '[data-tour="sidebar-nav"]',
              popover: {
                title: tr("tour.onboarding.navTitle"),
                description: tr("tour.onboarding.navBody"),
                side: "right",
                align: "start",
              },
            },
            // One step per core page: what it is for and how to use it. All
            // of them live in the sidebar, so the tour can explain the app
            // without navigating away from the dashboard. The old static
            // Modules page was replaced by backoffice-authored catalogue
            // entries with dynamic `catalog-*` keys (b7573f1), so it has no
            // stable `nav-modules` target and is intentionally not a step.
            ...(
              [
                "dashboard",
                "transactions",
                "budgets",
                "reports",
                "income",
              ] as const
            ).map((page) => ({
              element: `[data-tour="nav-${page}"]`,
              popover: {
                title: tr(`tour.onboarding.pages.${page}.title`),
                description: tr(`tour.onboarding.pages.${page}.body`),
                side: "right" as const,
                align: "start" as const,
              },
            })),
            {
              element: '[data-tour="quick-add"]',
              popover: {
                title: tr("tour.onboarding.addTitle"),
                description: tr("tour.onboarding.addBody"),
                side: "bottom",
                align: "end",
              },
            },
            {
              element: '[data-tour="finny"]',
              popover: {
                title: tr("tour.onboarding.finnyTitle"),
                description: tr("tour.onboarding.finnyBody"),
                side: "left",
                align: "end",
              },
            },
            withChangelogLink(
              {
                element: '[data-tour="version-badge"]',
                popover: {
                  title: tr("tour.onboarding.releaseTitle"),
                  description: tr("tour.onboarding.releaseBody"),
                  side: "right",
                  align: "end",
                },
              },
              tr("tour.changelogCta"),
            ),
          ]
        : [
            {
              popover: {
                title: tr("tour.whatsNew.title", { version: __APP_VERSION__ }),
                // The newest entry of the public changelog, not a fixed string:
                // the announcement used to advertise a release from months
                // earlier, because its copy only changed when someone
                // remembered to edit the locale files.
                description: latestRelease
                  ? langRef.current?.startsWith("es")
                    ? latestRelease.description.es
                    : latestRelease.description.en
                  : tr("tour.whatsNew.body"),
              },
            },
            withChangelogLink(
              {
                element: '[data-tour="version-badge"]',
                popover: {
                  title: tr("tour.whatsNew.changelogTitle"),
                  description: tr("tour.whatsNew.changelogBody"),
                  side: "right",
                  align: "end",
                },
              },
              tr("tour.changelogCta"),
            ),
          ];

      // The launcher is not mounted while Finny is hidden. Reveal it for the
      // "Meet Finny" step without persisting the preference, then let React
      // commit before driver.js measures the target.
      if (steps.some((step) => step.element === '[data-tour="finny"]')) {
        revealForTour();
        await new Promise<void>((resolve) => {
          window.requestAnimationFrame(() => {
            window.requestAnimationFrame(() => resolve());
          });
        });
      }

      const reachable = steps.filter(
        (step) => typeof step.element !== "string" || isReachable(step.element),
      );

      try {
        const tour = driver({
          steps: reachable,
          showProgress: true,
          progressText: tr("tour.progress", {
            current: "{{current}}",
            total: "{{total}}",
          }),
          nextBtnText: tr("tour.next"),
          prevBtnText: tr("tour.previous"),
          doneBtnText: tr("tour.done"),
          allowClose: true,
          smoothScroll: true,
          stagePadding: 8,
          stageRadius: 14,
          overlayColor: "#04070f",
          overlayOpacity: 0.74,
          popoverClass: "bg-tour",
          animate: !window.matchMedia("(prefers-reduced-motion: reduce)")
            .matches,
          onDestroyed: () => {
            restoreAfterTour();
            finish();
          },
        });

        tour.drive();
      } catch {
        // A broken tour must never block the app.
        restoreAfterTour();
        finish();
      }
    }, 700);
  }, [
    hasCompletedOnboarding,
    isLoading,
    pathname,
    t,
    revealForTour,
    restoreAfterTour,
  ]);

  return null;
}
