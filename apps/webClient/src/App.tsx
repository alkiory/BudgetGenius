import { initializeGoogleAuth } from "@adapters/auth";
import useRestoreSession from "@adapters/hooks/useLoadUser";
import { isNativePlatform } from "@infrastructure/native";
import ErrorBoundary from "@infrastructure/errorBoundary";
import { LocaleProvider } from "@infrastructure/i18n/LocaleProvider";
import ToastConfig from "@infrastructure/toast.config";
import { ApkUpdateGate } from "@presentation/components/app-update/apk-update-gate";
import { CookieConsentNotice } from "@presentation/components/cookie-consent-notice";
import { OfflineIndicator } from "@presentation/components/offline-indicator";
import RouteConfig from "@presentation/routes/route-config";
import { useNavigate } from "react-router";
import { useEffect } from "react";

function App() {
  const navigate = useNavigate();
  useRestoreSession();

  // Family invitation deep links: an invite URL opened on a device that has
  // the APK installed hands control back to the app (`bgg://join/<code>`).
  // Carry the code to the same `/join/<code>` web route the browser uses.
  useEffect(() => {
    if (!isNativePlatform()) return;

    let cleanup: (() => void) | undefined;
    void import("@capacitor/app")
      .then(({ App: CapacitorApp }) =>
        CapacitorApp.addListener("appUrlOpen", (event) => {
          try {
            const url = new URL(event.url);
            if (url.protocol !== "bgg:" || url.host !== "join") return;
            const code = url.pathname.replace(/^\/+/, "").trim();
            if (!code) return;
            navigate(`/join/${encodeURIComponent(code)}`);
          } catch {
            /* ignore malformed deep links */
          }
        }),
      )
      .then((handle) => {
        cleanup = () => void handle.remove();
      })
      .catch(() => {
        /* Native bridge unavailable: web flow still works. */
      });

    return () => {
      cleanup?.();
    };
  }, [navigate]);
  // Initialize the Google Credential Manager plugin exactly once at
  // startup so the bottom-sheet UI is instant on the first tap of the
  // Google button. `initializeGoogleAuth()` is idempotent at module
  // scope — sequential renders of this hook (including React StrictMode
  // double-mount) share the same memoised promise.
  useEffect(() => {
    initializeGoogleAuth().catch((err) => {
      // Non-fatal: if init fails (e.g. VITE_GOOGLE_WEB_CLIENT_ID
      // missing in this build), the fallback ladder in
      // HybridGoogleLoginStrategy will silently swap to the Web SDK.
      console.warn("Google native plugin initialization failed:", err);
    });
  }, []);
  return (
    <div className="App">
      <OfflineIndicator />
      <ErrorBoundary>
        <LocaleProvider>
          <RouteConfig />
          <CookieConsentNotice />
          {/* Android only; renders nothing on the web. */}
          <ApkUpdateGate />
        </LocaleProvider>
      </ErrorBoundary>
      <ToastConfig />
    </div>
  );
}

export default App;
