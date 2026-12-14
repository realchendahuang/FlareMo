import { CheckIcon, LanguagesIcon } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LOCALE_LABELS, type Locale, SUPPORTED_LOCALES, useI18n } from "@/i18n";
import { cn } from "@/lib/utils";

/** Native-name language switcher covering the same locales as the site. */
export function LocaleSwitcher({ className }: { className?: string }) {
  const { locale, setLocale, t } = useI18n();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t("language.toggle")}
        className={cn(
          "tone-trigger tone-focus inline-flex h-7 cursor-pointer items-center gap-1 rounded-[var(--tone-radius-md)] px-2 text-xs font-medium text-tone-ink-secondary transition-colors hover:bg-tone-hover hover:text-tone-ink",
          className,
        )}
        title={t("language.toggle")}
        type="button"
      >
        <LanguagesIcon className="shrink-0" />
        <span className="max-w-24 truncate">{LOCALE_LABELS[locale]}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-40">
        {SUPPORTED_LOCALES.map((next: Locale) => (
          <DropdownMenuItem
            className="flex items-center justify-between gap-3"
            key={next}
            onClick={() => setLocale(next)}
          >
            <span className={cn(next === locale && "text-tone-ink")}>
              {LOCALE_LABELS[next]}
            </span>
            {next === locale && <CheckIcon className="size-3.5 shrink-0" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
