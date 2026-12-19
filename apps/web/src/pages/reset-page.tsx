import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { resetPassword } from "@/api";
import { AuthPageFrame } from "@/components/auth-page-frame";
import {
  MIN_PASSWORD_LENGTH,
  NewPasswordFields,
} from "@/components/new-password-fields";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import { errorMessage } from "@/lib/error";

export function ResetPage({ token }: { token: string | undefined }) {
  const { t } = useI18n();
  const navigate = useNavigate({ from: "/reset" });
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const handleSubmit = async () => {
    if (!token) {
      setFormError(t("reset.missingToken"));
      return;
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setFormError(t("auth.passwordLength"));
      return;
    }
    if (newPassword !== confirmation) {
      setFormError(t("auth.passwordMismatch"));
      return;
    }

    setFormError(null);
    setIsSubmitting(true);
    try {
      await resetPassword({ token, newPassword });
      setDone(true);
    } catch (error) {
      setFormError(errorMessage(error, t("reset.failed")));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (done) {
    return (
      <AuthPageFrame title={t("reset.title")}>
        <Alert role="status" variant="success">
          {t("reset.success")}
        </Alert>
        <Button
          className="mt-4 w-full"
          variant="brand"
          onClick={() => void navigate({ replace: true, to: "/login" })}
        >
          {t("auth.signIn")}
        </Button>
      </AuthPageFrame>
    );
  }

  if (!token) {
    return (
      <AuthPageFrame title={t("reset.title")}>
        <div className="flex flex-col gap-4" role="status">
          <Alert variant="destructive">{t("reset.missingToken")}</Alert>
          <Button render={<Link to="/forgot-password" />} variant="outline">
            {t("auth.forgotPasswordTitle")}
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
      </AuthPageFrame>
    );
  }

  return (
    <AuthPageFrame
      description={t("reset.description")}
      title={t("reset.title")}
    >
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void handleSubmit();
        }}
      >
        <NewPasswordFields
          confirmation={confirmation}
          disabled={isSubmitting}
          idPrefix="reset"
          newPassword={newPassword}
          onConfirmationChange={setConfirmation}
          onNewPasswordChange={setNewPassword}
        />
        {formError && <Alert variant="destructive">{formError}</Alert>}
        <Button loading={isSubmitting} type="submit" variant="brand">
          {t("reset.submit")}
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
    </AuthPageFrame>
  );
}
