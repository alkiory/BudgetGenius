import { verifyEmail } from "@application/auth/auth.service";
import { Mail } from "@presentation/components/ui/animated-icons";
import { Button } from "@presentation/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@presentation/components/ui/card";
import { RoutePaths } from "@presentation/utils/routes";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router";

type VerifyStatus = "pending" | "success" | "error";

/**
 * Landing page of the confirmation link in the welcome email.
 *
 * The confirmation is a one-shot side effect, not cached data, so it is kept
 * out of React Query on purpose: React 19 StrictMode runs the effect twice in
 * development, and a mutation started by the discarded run stayed pending
 * forever in the UI even though the request had succeeded. Owning the promise
 * here means the run that survives is always the one that reports, and the
 * endpoint is idempotent so a repeated call is harmless.
 */
export default function VerifyEmailPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");
  const [status, setStatus] = useState<VerifyStatus>("pending");

  useEffect(() => {
    if (!token) {
      setStatus("error");
      return;
    }

    let cancelled = false;
    setStatus("pending");

    verifyEmail(token)
      .then(() => {
        if (!cancelled) setStatus("success");
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  const isSuccess = status === "success";
  const isError = status === "error";
  const loginHref = `${RoutePaths.Auth}/${RoutePaths.Login}`;

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="space-y-1 text-center">
        <div className="flex justify-center">
          <div className="rounded-full bg-primary/10 p-2">
            <Mail className="h-6 w-6 text-primary" />
          </div>
        </div>
        <CardTitle className="text-2xl font-bold">
          {isSuccess ? t("auth.emailVerified") : t("auth.verifyEmailTitle")}
        </CardTitle>
        <CardDescription>
          {isSuccess
            ? t("auth.emailVerifiedBody")
            : isError
            ? t("auth.verificationFailed")
            : t("auth.verifyingEmail")}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-center">
        {status !== "pending" && (
          <Button className="w-full" onClick={() => navigate(loginHref)}>
            {t("auth.returnToLogin")}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
