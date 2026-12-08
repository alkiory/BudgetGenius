import { ThemeProvider } from "@adapters/hooks/themeContext";
import { store } from "@adapters/store/rootStore";
import { BRAND, PUBLIC_SITE_URL } from "@infrastructure/brand";
import { resolveCanonicalRedirect } from "@infrastructure/canonical-origin";
import { initI18n } from "@infrastructure/i18n/i18n";
import { queryClient } from "@infrastructure/queryClient";
import { RoutePageViews } from "@presentation/components/analytics/route-page-views";
import { QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { BrowserRouter } from "react-router";
import App from "./App";
import "./index.css";
// Explicitly import @capacitor/core so Vite keeps it in the bundle even when
// no other module imports it from the main entry. The Capacitor native bridge
// injects `window.Capacitor` before our scripts run, but only if `@capacitor/
// core` is actually present in the bundle. Without this, the platform detection
// fallback in `@infrastructure/platform` kicks in (URL + UA heuristics) which
// works but is less robust than querying `Capacitor.isNativePlatform()`.
import "@capacitor/core";

// The active translation catalogue is a chunk of its own; the first paint
// waits for it so the app never flashes translation keys.
async function bootstrap() {
  await initI18n();

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <ReactQueryDevtools initialIsOpen={false} />
        <Provider store={store}>
          <BrowserRouter>
            <ThemeProvider>
              <App />
              <RoutePageViews />
            </ThemeProvider>
          </BrowserRouter>
        </Provider>
      </QueryClientProvider>
    </StrictMode>,
  );
}

// The legacy Firebase Hosting host keeps serving this bundle so old links,
// bookmarks and QR codes do not break. Firebase cannot 301 per hostname, so
// the bundle itself moves the legacy origin to the canonical one without
// dropping the path, query or hash. Local dev and the Capacitor WebView never
// match `legacyOrigins`, so the guard is a no-op there.
const canonicalRedirect = resolveCanonicalRedirect(
  window.location,
  PUBLIC_SITE_URL,
  BRAND.legacyOrigins,
);

if (canonicalRedirect) {
  window.location.replace(canonicalRedirect);
} else {
  void bootstrap();
}
