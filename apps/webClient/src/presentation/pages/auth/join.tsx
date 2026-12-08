import { RootState } from "@adapters/store/rootStore";
import LoadingPage from "@presentation/pages/loading";
import { APP_PATHS, RoutePaths } from "@presentation/utils/routes";
import { useSelector } from "react-redux";
import { useEffect } from "react";
import { Navigate, useParams } from "react-router";

/**
 * Landing route of an invitation link (`/join/<code>`), the URL encoded in the
 * QR the family panel shows.
 *
 * It does not join on its own: the person still chooses what to share, exactly
 * like typing the code by hand. It only carries the code to the right place —
 * the family page when there is a session, the login form (which forwards the
 * code after signing in) when there is not.
 */
export default function JoinInvitePage() {
  const { code = "" } = useParams();
  const isAuthenticated = useSelector(
    (state: RootState) => state.auth.isAuthenticated,
  );
  const user = useSelector((state: RootState) => state.auth.user);
  const authReady = useSelector((state: RootState) => state.auth.authReady);

  const clean = code.trim().toUpperCase();

  // On Android browsers, hand the invitation off to the installed APK when
  // possible. The intent URL opens the app if it is installed and falls back
  // to this same page otherwise, so web visitors still see the invitation.
  useEffect(() => {
    if (!authReady || !clean) return;
    const runningInApp =
      typeof window !== "undefined" &&
      (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } })
        .Capacitor?.isNativePlatform?.() === true;
    const isAndroidBrowser =
      typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
    if (isAndroidBrowser && !runningInApp) {
      const fallback = `${window.location.origin}/join/${encodeURIComponent(clean)}`;
      const intentUrl = `intent://join/${encodeURIComponent(clean)}#Intent;scheme=bgg;package=com.budgetgenius.mobile;S.browser_fallback_url=${encodeURIComponent(fallback)};end`;
      window.location.replace(intentUrl);
    }
  }, [authReady, clean]);

  if (!authReady) {
    return <LoadingPage />;
  }

  if (!clean) {
    return <Navigate to={RoutePaths.Home} replace />;
  }

  const invite = encodeURIComponent(clean);
  if (isAuthenticated || user) {
    return <Navigate to={`${APP_PATHS.family}?invite=${invite}`} replace />;
  }

  return (
    <Navigate
      to={`${RoutePaths.Auth}/${RoutePaths.Login}?invite=${invite}`}
      replace
    />
  );
}
