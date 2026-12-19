import { CheckIcon, MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import { type Theme, useTheme } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import type { TranslationKey, TranslationParams } from "@/i18n";
import { cn } from "@/lib/utils";

type AppearancePanelProps = {
  t: (key: TranslationKey, params?: TranslationParams) => string;
};

export function AppearancePanel({ t }: AppearancePanelProps) {
  const { theme, setTheme } = useTheme();

  const themes: {
    id: Theme;
    label: string;
    description: string;
    icon: typeof SunIcon;
  }[] = [
    {
      id: "system",
      label: t("theme.system"),
      description: t("theme.systemDescription"),
      icon: MonitorIcon,
    },
    {
      id: "light",
      label: t("theme.light"),
      description: t("theme.lightDescription"),
      icon: SunIcon,
    },
    {
      id: "dark",
      label: t("theme.dark"),
      description: t("theme.darkDescription"),
      icon: MoonIcon,
    },
  ];

  return (
    <div className="tone-stack flex flex-col gap-5">
      <div
        aria-label={t("theme.title")}
        className="grid grid-cols-3 gap-2.5 sm:gap-3"
        role="radiogroup"
      >
        {themes.map((item) => {
          const active = theme === item.id;
          const Icon = item.icon;
          return (
            <Button
              aria-checked={active}
              key={item.id}
              role="radio"
              type="button"
              variant="ghost"
              onClick={() => setTheme(item.id)}
              className={cn(
                "tone-card tone-press-card group relative flex h-auto flex-col items-center rounded-[var(--tone-radius-lg)] border p-2.5 text-center font-normal whitespace-normal sm:p-3.5",
                active
                  ? "border-tone-accent bg-tone-card ring-1 ring-tone-accent-border shadow-[var(--tone-shadow-card)] hover:bg-tone-card"
                  : "border-tone-border bg-tone-card hover:border-tone-border-strong hover:bg-tone-hover",
              )}
            >
              {/* Flat paper preview block without nested rings or icon circles */}
              <div
                className={cn(
                  "relative mb-2.5 flex h-14 w-full items-center justify-center overflow-hidden rounded-[var(--tone-radius-md)] sm:mb-3 sm:h-20",
                  item.id === "light" &&
                    "bg-swatch-radix-sand-light-ground text-swatch-pure-ink-monochrome-light",
                  item.id === "dark" &&
                    "bg-swatch-radix-sand-dark-ground text-swatch-pure-ink-monochrome-dark",
                  item.id === "system" &&
                    "bg-gradient-to-r from-swatch-radix-sand-light-ground from-50% to-swatch-radix-sand-dark-ground to-50% text-tone-ink",
                )}
              >
                <Icon
                  aria-hidden="true"
                  className={cn(
                    "size-5",
                    item.id === "system" &&
                      "mix-blend-difference text-swatch-pure-ink-monochrome-dark",
                  )}
                />

                {active && (
                  <CheckIcon
                    aria-hidden="true"
                    className="absolute top-2 end-2 size-4 text-tone-accent-ink"
                  />
                )}
              </div>

              <div className="flex items-center gap-1.5 text-sm font-medium text-tone-ink">
                <span>{item.label}</span>
              </div>
              <span className="mt-0.5 hidden text-[13px] text-tone-ink-muted sm:block">
                {item.description}
              </span>
            </Button>
          );
        })}
      </div>

      {/* A keyboard shortcut means nothing on a touch screen. */}
      <p className="hidden items-center justify-end gap-2 px-1 text-[13px] text-tone-ink-muted sm:flex">
        <span>{t("theme.shortcutTip")}</span>
        <Kbd>D</Kbd>
      </p>
    </div>
  );
}
