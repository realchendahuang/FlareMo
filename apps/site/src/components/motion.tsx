import { type ReactNode, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/* ============ 动效 token：对齐 Tone UI --tone-ease-out 与时长预算 ============ */

/** Tone UI 标准减速缓动（cubic-bezier(0.23, 1, 0.32, 1)） */
export const easeOutQuint: [number, number, number, number] = [
  0.23, 1, 0.32, 1,
];

/** 轻量阻尼回弹 */
export const springPop = {
  type: "spring" as const,
  stiffness: 320,
  damping: 26,
};

/* ============ SSR 安全入场：零运行时动效库依赖 ============ */

export function useHydrated() {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    setHydrated(true);
  }, []);
  return hydrated;
}

/** 系统「减弱动态」偏好（SSR 安全）；为真时所有动效直接渲染静态最终态 */
export function useReducedMotionPreference() {
  const [reduced, setReduced] = useState(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return false;
    }
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return reduced;
}

/* ============ Reveal / RevealGroup / RevealItem / PopIn ============ */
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

export function PopIn({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={className}>{children}</div>;
}

/* ============ AnimatedNumber：数字滚动（遵循 font-sans tone-tabular） ============ */

function formatNumber(n: number, locale: string): string {
  return new Intl.NumberFormat(locale).format(n);
}

/** Quintic ease-out approximation matching Tone UI deceleration. */
function easeOut(t: number): number {
  const inv = 1 - t;
  return 1 - inv * inv * inv * inv * inv;
}

export function AnimatedNumber({
  value,
  className,
  prefix = "",
  suffix = "",
  locale = "en-US",
}: {
  value: number;
  className?: string;
  prefix?: string;
  suffix?: string;
  locale?: string;
}) {
  const reduced = useReducedMotionPreference();
  const [display, setDisplay] = useState(value);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (
      reduced ||
      typeof window === "undefined" ||
      typeof window.requestAnimationFrame !== "function" ||
      (typeof document !== "undefined" &&
        document.visibilityState !== "visible")
    ) {
      setDisplay(value);
      return;
    }
    const durationMs = 240;
    const startTime = performance.now();
    let frameId = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      setDisplay(Math.round(value * easeOut(progress)));
      if (progress < 1) {
        frameId = window.requestAnimationFrame(tick);
      }
    };
    frameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameId);
  }, [value, reduced]);

  return (
    <span
      className={cn("font-sans tone-tabular", className)}
      aria-live="polite"
    >
      {prefix}
      {formatNumber(display, locale)}
      {suffix}
    </span>
  );
}
