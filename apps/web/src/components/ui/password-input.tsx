import * as React from "react"
import { EyeIcon, EyeOffIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Input } from "@/components/ui/input"
import { useI18n } from "@/i18n"

function PasswordInput({ className, ...props }: Omit<React.ComponentProps<"input">, "type">) {
  const { t } = useI18n()
  const [visible, setVisible] = React.useState(false)

  return (
    <div className="relative w-full">
      <Input type={visible ? "text" : "password"} className={cn("pe-9", className)} {...props} />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? t("auth.hidePassword") : t("auth.showPassword")}
        aria-pressed={visible}
        className="tone-icon-btn tone-focus absolute inset-y-0 end-0 flex items-center rounded-[var(--tone-radius-sm)] px-2.5 text-tone-ink-muted transition-colors hover:text-tone-ink"
      >
        {visible ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
      </button>
    </div>
  )
}

export { PasswordInput }
