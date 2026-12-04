import type { Analytics } from "firebase/analytics";
import type { FirebaseApp } from "firebase/app";
import { hasAnalyticsConsent } from "./cookie-consent";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
};

const hasRequiredConfig = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId,
);

let app: FirebaseApp | null = null;
let appPromise: Promise<FirebaseApp | null> | null = null;
let analytics: Analytics | null = null;
let lastTrackedPage: string | null = null;

/**
 * The Firebase SDK is ~38 KB gzipped and the app only needs it when somebody
 * actually signs in with Google or accepts analytics cookies. Everything is
 * imported on demand instead of at module load, so opening the dashboard does
 * not download it.
 */
export function getFirebaseApp(): Promise<FirebaseApp | null> {
  if (app) return Promise.resolve(app);
  if (!appPromise) {
    appPromise = (async () => {
      if (!hasRequiredConfig) {
        if (typeof window !== "undefined") {
          console.warn(
            "Firebase configuration is incomplete (missing VITE_FIREBASE_API_KEY, " +
              "VITE_FIREBASE_PROJECT_ID, or VITE_FIREBASE_APP_ID). Skipping Firebase " +
              "initialization — signup/login via email/password will still work.",
          );
        }
        return null;
      }
      try {
        const { initializeApp } = await import("firebase/app");
        app = initializeApp(firebaseConfig);
        return app;
      } catch (e) {
        console.warn("Firebase app could not be initialized.", e);
        return null;
      }
    })();
  }
  return appPromise;
}

/**
 * Sends one GA4 page_view for a named screen. Callers pass the route pattern
 * (see presentation/utils/page-view-path) so invitation codes, catalogue keys,
 * user ids and query tokens never reach Analytics. Consent is checked on every
 * call; startAnalytics reports the initial screen while RoutePageViews watches
 * the rest, and the last-path guard removes the overlap.
 */
export function trackPageView(pagePath: string, pageTitle: string): void {
  if (typeof window === "undefined" || !analytics || !hasAnalyticsConsent()) {
    return;
  }
  if (lastTrackedPage === pagePath) return;

  lastTrackedPage = pagePath;
  const instance = analytics;
  const pageLocation = new URL(pagePath, window.location.origin).href;

  void import("firebase/analytics")
    .then(({ logEvent }) => {
      logEvent(instance, "page_view", {
        page_location: pageLocation,
        page_path: pagePath,
        page_title: pageTitle,
      });
    })
    .catch((e) => {
      console.warn("Firebase Analytics page_view could not be sent.", e);
    });
}

/**
 * Loads Analytics only once the visitor has accepted every cookie. The landing
 * and the app both write the answer through infrastructure/cookie-consent, so
 * either surface can grant it; the app's notice starts Analytics on the first
 * load that already carries the full consent.
 *
 * Firebase's automatic page_view is disabled so every screen is reported by
 * trackPageView with a normalized path; the caller passes the current one.
 */
export async function startAnalytics(
  pagePath: string,
  pageTitle: string,
): Promise<void> {
  if (analytics) return;
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (!hasAnalyticsConsent()) return;
  if (!firebaseConfig.measurementId) {
    console.warn(
      "Firebase Analytics is not configured (missing VITE_FIREBASE_MEASUREMENT_ID). " +
        "Skipping Analytics.",
    );
    return;
  }

  const firebaseApp = await getFirebaseApp();
  if (!firebaseApp) return;

  try {
    const { initializeAnalytics, isSupported } = await import(
      "firebase/analytics"
    );
    if (!(await isSupported()) || analytics) return;
    analytics = initializeAnalytics(firebaseApp, {
      config: { send_page_view: false },
    });
    trackPageView(pagePath, pageTitle);
  } catch (e) {
    console.warn("Firebase Analytics could not be initialized.", e);
  }
}
