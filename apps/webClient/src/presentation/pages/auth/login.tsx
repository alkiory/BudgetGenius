import { loginAction, setUser } from "@adapters/slices/auth/authSlice";
import { login } from "@application/auth/auth.service";
import { isNativePlatform } from "@infrastructure/platform";
import { BrandDots } from "@presentation/components/loader";
import { SocialLoginButtons } from "@presentation/components/social-buttons-login";
import { Mail } from "@presentation/components/ui/animated-icons";
import { Button } from "@presentation/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@presentation/components/ui/card";
import { Input } from "@presentation/components/ui/input";
import { Label } from "@presentation/components/ui/label";
import { Separator } from "@presentation/components/ui/separator";
import { goToLanding } from "@presentation/utils/landing";
import { APP_PATHS, RoutePaths } from "@presentation/utils/routes";
import { useMutation } from "@tanstack/react-query";
import type { AxiosError } from "axios";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useDispatch } from "react-redux";
import { Link, useNavigate, useSearchParams } from "react-router";

export default function LoginPage() {
  const { t } = useTranslation();
  // The Google OAuth callback is a browser navigation, so the 409 of a
  // concurrent signup reaches the SPA as `?error=email_in_use`
  // (`AuthController.googleCallback`). Surface it instead of dropping the user
  // on a silent login form.
  const [searchParams] = useSearchParams();
  // Set when the visitor arrived from a QR or a shared invitation link.
  const inviteCode = (searchParams.get("invite") ?? "").trim().toUpperCase();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  // Derived on every render instead of seeded into state: a language switch
  // re-translates the banner, and a failed submit takes precedence over the
  // stale query parameter.
  const oauthError =
    searchParams.get("error") === "email_in_use" ? t("auth.emailInUse") : null;
  const error = formError ?? oauthError;
  const [loading, setLoading] = useState(false);

  const dispatch = useDispatch();
  const navigate = useNavigate();
  // Module-scope lazy cache in @infrastructure/native makes this cheap
  // (O(1) cache hit on every call after the first).
  const isNative = isNativePlatform();

  const { mutate: loginMutation } = useMutation({
    mutationKey: ["login"],
    mutationFn: login,
    onSuccess: (data: Awaited<ReturnType<typeof login>>) => {
      // The backend returns `{ user, message }` from /auth/login.
      // Populate the store immediately so dashboard components don't
      // break while useRestoreSession's /user/profile is still in-flight.
      if (data?.user) {
        dispatch(setUser(data.user));
      }
      dispatch(loginAction());
      setLoading(true);
      setTimeout(() => {
        // An invitation link keeps its purpose after signing in: land on the
        // family page with the code already filled instead of the dashboard.
        navigate(
          inviteCode
            ? `${APP_PATHS.family}?invite=${encodeURIComponent(inviteCode)}`
            : RoutePaths.App + "/" + RoutePaths.Dashboard,
        );
        setLoading(false);
      }, 1000);
    },
    onError: (error: AxiosError<{ message?: string; code?: string }>) => {
      console.error("Login error:", error);
      const serverMessage = error.response?.data?.message;
      const status = error.response?.status;
      // A Google account has no password to try: say which button works
      // instead of leaving the visitor with the API's own sentence.
      const accountUsesGoogle = error.response?.data?.code === "PASSWORD_NOT_SET";

      // Never print the raw AxiosError: it showed the whole request config
      // and stack on the login card. Each branch answers with one sentence.
      if (status === 401) {
        setFormError(
          accountUsesGoogle
            ? t("auth.accountUsesGoogle")
            : serverMessage || t("auth.invalidCredentials"),
        );
      } else if (status === 429) {
        setFormError(t("auth.rateLimited"));
      } else if (!error.response) {
        setFormError(t("auth.connectionError"));
      } else {
        setFormError(serverMessage || t("auth.loginFailed"));
      }

      setLoading(false);
    },
  });

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    loginMutation({ email, password });
  };

  if (loading) {
    return (
      <div className="flex h-full w-full items-center justify-center">
        <Card className="w-full max-w-md">
          <CardContent
            role="status"
            aria-live="polite"
            className="flex flex-col items-center gap-4 pt-12 pb-12"
          >
            <BrandDots size="lg" className="text-teal-600 dark:text-teal-300" />
            <span className="text-sm text-slate-500 dark:text-slate-400">
              {t("common.loading")}
            </span>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="w-full h-full flex items-center justify-center">
      {!isNative && (
        <Button
          variant="default"
          className="absolute left-4 top-[max(env(safe-area-inset-top),1rem)] md:left-8 md:top-8 animate-shake"
          onClick={goToLanding}
        >
          {t("auth.goBack")}
        </Button>
      )}
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-1 text-center">
          <div className="flex justify-center">
            <div className="rounded-full bg-primary/10 p-2">
              <Mail className="h-6 w-6 text-primary" aria-hidden="true" />
            </div>
          </div>
          <CardTitle className="text-2xl font-bold">
            {t("auth.welcomeBack")}
          </CardTitle>
          <CardDescription>{t("auth.signInToAccount")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">{t("auth.email")}</Label>
              <Input
                id="email"
                type="email"
                placeholder={t("auth.emailPlaceholder")}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">{t("auth.password")}</Label>
                <Link
                  to="/auth/forgot-password"
                  className="text-xs text-primary hover:underline"
                >
                  {t("auth.forgotPassword")}
                </Link>
              </div>
              <Input
                id="password"
                type="password"
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            {error && <p className="text-rose-500">{error}</p>}
            <Button variant="default" type="submit" className="star-cta w-full">
              {t("auth.signIn")}
            </Button>
          </form>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <Separator className="w-full" />
            </div>
            <div className="relative flex justify-center">
              <span className="bg-white px-2 text-xs text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                {t("auth.orContinueWith")}
              </span>
            </div>
          </div>

          <SocialLoginButtons />
        </CardContent>
        <CardFooter className="flex justify-center">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t("auth.dontHaveAccount")}{" "}
            <Link
              to={RoutePaths.Auth + "/" + RoutePaths.Signup}
              className="text-primary hover:underline"
            >
              {t("auth.signUp")}
            </Link>
          </p>
        </CardFooter>
      </Card>
    </div>
  );
}
