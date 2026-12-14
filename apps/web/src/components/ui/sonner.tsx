"use client"

import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="system"
      className="toaster group"
      icons={{
        success: (
          <CircleCheckIcon className="size-4 text-tone-success" />
        ),
        info: (
          <InfoIcon className="size-4 text-tone-info" />
        ),
        warning: (
          <TriangleAlertIcon className="size-4 text-tone-warning" />
        ),
        error: (
          <OctagonXIcon className="size-4 text-tone-danger" />
        ),
        loading: (
          <Loader2Icon className="size-4 text-tone-ink-muted motion-safe:animate-spin" />
        ),
      }}
      style={
        {
          "--normal-bg": "var(--tone-bg-popover)",
          "--normal-text": "var(--tone-ink)",
          "--normal-border": "var(--tone-border)",
          "--border-radius": "var(--tone-radius-lg)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast glass tone-glass-floating",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
