import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AuthPageFrame } from "@/components/auth-page-frame";
import { Spinner } from "@/components/ui/spinner";
import { type TranslationKey, useI18n } from "@/i18n";

/**
 * Shared token-confirmation flow behind /verify-email and
 * /verify-email-change: fire the token at its endpoint once, then render
 * pending / success / invalid inside the auth frame. The pages differ only
 * in endpoint, query key and copy — all three arrive as props.
 */
export function VerifyTokenPage({
  token,
  queryKey,
  verify,
  title,
  success,
  invalid,
  errorAction,
}: {
  token: string;
  queryKey: string;
  verify: (token: string) => Promise<unknown>;
  title: TranslationKey;
  success: TranslationKey;
  invalid: TranslationKey;
  errorAction?: { label: TranslationKey; to: string };
}) {
  const { t } = useI18n();
  const [result, setResult] = useState<"pending" | "ok" | "error">("pending");

  const verifyQuery = useQuery({
    queryKey: [queryKey, token],
    queryFn: () => verify(token),
    retry: false,
    enabled: token.length > 0,
  });

  useEffect(() => {
    if (token.length === 0) {
      setResult("error");
      return;
    }
    if (verifyQuery.isSuccess) setResult("ok");
    if (verifyQuery.isError) setResult("error");
  }, [token, verifyQuery.isSuccess, verifyQuery.isError]);

  return (
    <AuthPageFrame title={t(title)}>
      {result === "pending" && (
        <div
          className="flex items-center gap-2 text-sm text-tone-ink-muted"
          role="status"
        >
          <Spinner className="size-4 shrink-0" />
          <span>{t("auth.verifyEmailVerifying")}</span>
        </div>
      )}
      {result === "ok" && (
        <div className="flex flex-col gap-3">
          <p className="text-sm leading-6 text-tone-ink-muted">{t(success)}</p>
          <Link
            className="tone-focus w-fit rounded-[var(--tone-radius-sm)] text-sm font-medium text-tone-accent-ink underline-offset-4 hover:underline"
            to="/login"
          >
            {t("auth.signIn")}
          </Link>
        </div>
      )}
      {result === "error" && (
        <div className="flex flex-col gap-3">
          {/* An expired link is a dead end to explain, not an alarm: muted
              like the success copy, so the one link below stays the only
              colored thing on the card. */}
          <p className="text-sm leading-6 text-tone-ink-muted">{t(invalid)}</p>
          <div className="flex flex-wrap items-center gap-4">
            {errorAction && (
              <Link
                className="tone-focus w-fit rounded-[var(--tone-radius-sm)] text-sm font-medium text-tone-accent-ink underline-offset-4 hover:underline"
                to={errorAction.to}
              >
                {t(errorAction.label)}
              </Link>
            )}
            <Link
              className={
                errorAction
                  ? "tone-focus w-fit rounded-[var(--tone-radius-sm)] text-sm font-medium text-tone-ink-muted underline-offset-4 hover:text-tone-ink hover:underline"
                  : "tone-focus w-fit rounded-[var(--tone-radius-sm)] text-sm font-medium text-tone-accent-ink underline-offset-4 hover:underline"
              }
              to="/login"
            >
              {t("auth.signIn")}
            </Link>
          </div>
        </div>
      )}
    </AuthPageFrame>
  );
}
