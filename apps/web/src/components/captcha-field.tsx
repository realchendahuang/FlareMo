import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";

type TencentCaptchaInstance = { show?: () => void };
type TencentCaptchaWindow = Window & {
  TencentCaptcha?: new (
    appId: string,
    cb: (res: unknown) => void,
  ) => TencentCaptchaInstance;
};

/**
 * Dynamic captcha host for the register form. Renders nothing for provider
 * `none`; for `tencent` it lazy-loads the Tencent Captcha script once, shows
 * the floating widget, and reports the issued ticket via onVerify. The
 * generic `http` provider is not widget-capable yet — the register form
 * blocks submission until a ticket header is present, so operator-side
 * integrations can inject their own widget through the same seam.
 */
export function CaptchaField({
  provider,
  siteKey,
  onTicket,
  disabled,
}: {
  provider: "none" | "tencent" | "http";
  siteKey: string | null;
  onTicket: (ticket: string, randstr: string) => void;
  disabled: boolean;
}) {
  const { t } = useI18n();
  const [verifying, setVerifying] = useState(false);
  const [failed, setFailed] = useState(false);
  const callbackRef = useRef(onTicket);
  callbackRef.current = onTicket;
  const instanceRef = useRef<TencentCaptchaInstance | null>(null);

  const openWidget = useCallback(() => {
    if (!siteKey) return;
    const win = window as TencentCaptchaWindow;
    if (!win.TencentCaptcha) {
      setFailed(true);
      setVerifying(false);
      return;
    }
    setVerifying(true);
    setFailed(false);
    try {
      const instance =
        instanceRef.current ??
        new win.TencentCaptcha(String(siteKey), (result) => {
          setVerifying(false);
          const res = result as {
            ret?: number;
            ticket?: string;
            randstr?: string;
          };
          if (res.ret === 0 && res.ticket) {
            setFailed(false);
            callbackRef.current(res.ticket, res.randstr ?? "");
          } else {
            setFailed(true);
          }
        });
      instanceRef.current = instance;
      if (typeof instance?.show === "function") {
        instance.show();
      } else {
        setVerifying(false);
      }
    } catch {
      setVerifying(false);
      setFailed(true);
    }
  }, [siteKey]);

  useEffect(() => {
    if (provider !== "tencent" || !siteKey) return;
    setFailed(false);
    instanceRef.current = null;
    const existing = document.querySelector<HTMLScriptElement>(
      "script[data-flaremo-captcha]",
    );
    const onLoad = () => openWidget();
    if (existing) {
      if ((window as TencentCaptchaWindow).TencentCaptcha) {
        onLoad();
        return;
      }
      existing.addEventListener("load", onLoad);
      return () => existing.removeEventListener("load", onLoad);
    }
    const script = document.createElement("script");
    script.dataset.flaremoCaptcha = "1";
    script.src = "https://ssl.captcha.qq.com/TCaptcha.js";
    script.async = true;
    script.addEventListener("load", onLoad);
    document.head.appendChild(script);
    return () => script.removeEventListener("load", onLoad);
  }, [provider, siteKey, openWidget]);

  if (provider === "none") return null;

  return (
    <div className="flex flex-col gap-1.5">
      {provider === "tencent" ? (
        <Button
          className="min-w-28 w-fit"
          disabled={disabled}
          loading={verifying}
          size="sm"
          variant="outline"
          onClick={openWidget}
          type="button"
        >
          {t("auth.captchaVerifyAction")}
        </Button>
      ) : (
        <p className="text-[13px] text-tone-ink-muted">
          {t("auth.captchaRequired")}
        </p>
      )}
      {failed && (
        <p className="text-sm text-[var(--tone-danger-ink)]">
          {t("auth.captchaFailed")}
        </p>
      )}
    </div>
  );
}
