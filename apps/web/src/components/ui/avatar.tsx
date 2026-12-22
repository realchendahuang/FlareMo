import type { ComponentType, HTMLAttributes } from "react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export type AvatarFallbackVariant =
  | "beam"
  | "pixel"
  | "bauhaus"
  | "marble"
  | "ring"
  | "initials";

export interface AvatarProps extends HTMLAttributes<HTMLDivElement> {
  src?: string | null;
  name?: string | null;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  fallbackVariant?: AvatarFallbackVariant;
}

type BoringAvatarProps = {
  className?: string;
  colors?: string[];
  name?: string;
  size?: number | string;
  variant?: Exclude<AvatarFallbackVariant, "initials">;
};

type BoringAvatarComponent = ComponentType<BoringAvatarProps>;

let cachedBoringAvatar: BoringAvatarComponent | null = null;
let pendingBoringAvatar: Promise<BoringAvatarComponent | null> | null = null;

/**
 * Loads `boring-avatars` on demand without `React.lazy` so an offline chunk
 * fetch degrades silently to the initials badge instead of throwing to the
 * root error boundary, and clears the pending promise so a later online mount
 * can retry cleanly.
 */
function loadBoringAvatar(): Promise<BoringAvatarComponent | null> {
  if (cachedBoringAvatar) return Promise.resolve(cachedBoringAvatar);
  if (!pendingBoringAvatar) {
    pendingBoringAvatar = import("boring-avatars")
      .then((module) => {
        cachedBoringAvatar = module.default as BoringAvatarComponent;
        return cachedBoringAvatar;
      })
      .catch(() => {
        pendingBoringAvatar = null;
        return null;
      });
  }
  return pendingBoringAvatar;
}

const SIZE_CLASSES = {
  xs: "size-5 text-xs",
  sm: "size-6 text-xs",
  md: "size-8 text-sm",
  lg: "size-12 text-base",
  xl: "size-16 text-xl",
};

/* tone-compliance-ignore:start */
// boring-avatars parses 6-digit hex strings for internal luminance math.
export const FLAREMO_AVATAR_PALETTE = [
  "#1a1a17",
  "#504f4a",
  "#d95d39",
  "#1a7e64",
  "#e6e6e1",
];
/* tone-compliance-ignore:end */

function getInitial(name?: string | null): string {
  if (!name) return "?";
  const trimmed = name.trim();
  if (!trimmed) return "?";
  // Handle UTF-16 surrogate pairs / code points cleanly
  const firstChar = Array.from(trimmed)[0];
  return firstChar ? firstChar.toUpperCase() : "?";
}

export function Avatar({
  src,
  name,
  size = "md",
  fallbackVariant = "beam",
  className,
  ...props
}: AvatarProps) {
  const [imgError, setImgError] = useState(false);
  const [BoringAvatar, setBoringAvatar] =
    useState<BoringAvatarComponent | null>(() => cachedBoringAvatar);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  const showImage = Boolean(src && !imgError);
  const seed = name?.trim() || "FlareMo";
  const isInitials = fallbackVariant === "initials";
  const needsGeometric = !showImage && !isInitials;
  const initial = getInitial(name);

  useEffect(() => {
    if (!needsGeometric || BoringAvatar) return;
    let cancelled = false;
    void loadBoringAvatar().then((loaded) => {
      if (!cancelled && loaded) {
        setBoringAvatar(() => loaded);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [needsGeometric, BoringAvatar]);

  const showInitials = !showImage && (isInitials || !BoringAvatar);

  return (
    <div
      aria-label={name ?? "Avatar"}
      className={cn(
        "relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-[var(--tone-radius-pill)] font-medium shadow-[var(--tone-shadow-xs)] transition-colors",
        SIZE_CLASSES[size],
        showInitials &&
          "border border-tone-border bg-tone-subtle text-tone-ink-secondary",
        className,
      )}
      role="img"
      {...props}
    >
      {showImage ? (
        <img
          alt={name ?? "Avatar"}
          className="size-full object-cover"
          decoding="async"
          loading="lazy"
          referrerPolicy="no-referrer"
          src={src ?? undefined}
          onError={() => setImgError(true)}
        />
      ) : !isInitials && BoringAvatar ? (
        <BoringAvatar
          className="size-full block"
          colors={FLAREMO_AVATAR_PALETTE}
          name={seed}
          size="100%"
          variant={fallbackVariant}
        />
      ) : (
        <span className="leading-none">{initial}</span>
      )}
    </div>
  );
}
