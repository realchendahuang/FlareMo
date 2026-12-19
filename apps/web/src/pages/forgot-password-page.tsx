import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { getRegistrationStatus, requestPasswordReset } from "@/api";
import { AuthPageFrame } from "@/components/auth-page-frame";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n";
import { errorMessage } from "@/lib/error";
import { queryKeys } from "@/lib/query-keys";

export function ForgotPasswordPage() {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // The registration status is public and doubles as the deployment's
  // "transactional email configured" signal: without an email provider the
  // only reset path is the self-hosted recovery-key flow.
  const statusQuery = useQuery({
    queryKey: queryKeys.authRegistrationStatus,
    queryFn: getRegistrationStatus,
    retry: false,
  });
  const emailProviderEnabled =
    statusQuery.data?.email_verification_required === true;

  const handleSubmit = async () => {
    setFormError(null);
    setIsSubmitting(true);
    try {
      await requestPasswordReset(email.trim());
      setSent(true);
    } catch (error) {
      setFormError(errorMessage(error, t("auth.forgotPasswordFailed")));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (sent) {
    return (
      <AuthPageFrame title={t("auth.forgotPasswordTitle")}>
        <div className="flex flex-col gap-3">
          <p className="text-sm leading-6 text-tone-ink-muted">
            {t("auth.forgotPasswordSent")}
          </p>
          <Link
            className="tone-focus w-fit rounded-[var(--tone-radius-sm)] text-sm font-medium text-tone-accent-ink underline-offset-4 hover:underline"
            to="/login"
          >
            {t("auth.signIn")}
          </Link>
        </div>
      </AuthPageFrame>
    );
  }

  return (
    <AuthPageFrame
      description={t("auth.forgotPasswordDescription")}
      title={t("auth.forgotPasswordTitle")}
    >
      {statusQuery.isPending && (
        <div aria-hidden="true" className="flex flex-col gap-4">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      )}
      {statusQuery.isError && (
        <Alert variant="destructive">
          <div className="flex flex-col gap-2">
            <span>{t("auth.statusUnavailable")}</span>
            <Button
              className="w-fit"
              disabled={statusQuery.isFetching}
              size="sm"
              type="button"
              variant="outline"
              onClick={() => void statusQuery.refetch()}
            >
              {t("common.retry")}
            </Button>
          </div>
        </Alert>
      )}
      {statusQuery.isSuccess && !emailProviderEnabled && (
        <div className="flex flex-col gap-4" role="status">
          <Alert variant="warning">
            {t("auth.forgotPasswordSelfHostHint")}
          </Alert>
          <Button render={<Link to="/recover" />} variant="brand">
            {t("auth.forgotPasswordRecoverLink")}
          </Button>
          <p className="text-center text-sm">
            <Link
              className="tone-focus rounded-[var(--tone-radius-sm)] text-tone-ink-muted underline-offset-4 hover:text-tone-ink hover:underline"
              to="/login"
            >
              {t("auth.signIn")}
            </Link>
          </p>
        </div>
      )}
      {statusQuery.isSuccess && emailProviderEnabled && (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void handleSubmit();
          }}
        >
          <label
            className="tone-field flex flex-col gap-1.5 text-sm font-medium text-tone-ink-secondary"
            htmlFor="forgot-password-email"
          >
            {t("auth.email")}
            <Input
              autoComplete="email"
              disabled={isSubmitting}
              id="forgot-password-email"
              required
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          {formError && <Alert variant="destructive">{formError}</Alert>}
          <Button loading={isSubmitting} type="submit" variant="brand">
            {t("auth.forgotPasswordSubmit")}
          </Button>
          <p className="text-center text-sm">
            <Link
              className="tone-focus rounded-[var(--tone-radius-sm)] text-tone-ink-muted underline-offset-4 hover:text-tone-ink hover:underline"
              to="/login"
            >
              {t("auth.signIn")}
            </Link>
          </p>
        </form>
      )}
    </AuthPageFrame>
  );
}
