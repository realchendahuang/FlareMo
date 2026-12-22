import type { ReactNode } from "react";

/* ============ Reveal / RevealGroup / RevealItem ============ */
/* SSG 首帧已完全可见（不应用 hidden 初始态，避免 LCP/hydration 闪烁）。 */

export function Reveal({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  return <div className={className}>{children}</div>;
}

export function RevealGroup({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
  stagger?: number;
}) {
  return <div className={className}>{children}</div>;
}

export function RevealItem({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
  y?: number;
}) {
  return <div className={className}>{children}</div>;
}
