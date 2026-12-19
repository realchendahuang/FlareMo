import { Collapsible } from "@base-ui/react/collapsible";
import { ChevronDownIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useI18n } from "@/i18n";
import { extractOutline } from "@/lib/markdown-outline";
import { cn } from "@/lib/utils";

/** Table of contents for a long transcript, with the active section marked. */
export function MemoOutline({
  className,
  content,
}: {
  className?: string;
  content: string;
}) {
  const { t } = useI18n();
  const entries = useMemo(() => extractOutline(content), [content]);
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    if (entries.length === 0) return;
    const targets = entries
      .map((entry) => document.getElementById(entry.id))
      .filter((node): node is HTMLElement => node !== null);
    if (targets.length === 0) return;

    const observer = new IntersectionObserver(
      (records) => {
        const visible = records
          .filter((record) => record.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) setActiveId(visible[0].target.id);
      },
      { rootMargin: "-96px 0px -70% 0px" },
    );
    for (const target of targets) observer.observe(target);
    return () => observer.disconnect();
  }, [entries]);

  if (entries.length < 2) return null;

  const list = (
    <ol className="flex flex-col gap-1">
      {entries.map((entry) => (
        <li key={entry.id}>
          <a
            aria-current={activeId === entry.id ? "location" : undefined}
            className={cn(
              "tone-focus block truncate rounded-[var(--tone-radius-sm)] px-2 py-2 text-xs transition-colors hover:bg-tone-hover hover:text-tone-ink lg:py-1",
              entry.depth > 2 && "ps-5",
              entry.depth === 2 && "ps-3.5",
              activeId === entry.id
                ? "bg-tone-accent-soft font-medium text-tone-accent-ink"
                : "text-tone-ink-muted",
            )}
            href={`#${entry.id}`}
            onClick={(event) => {
              event.preventDefault();
              const reducedMotion = window.matchMedia(
                "(prefers-reduced-motion: reduce)",
              ).matches;
              document.getElementById(entry.id)?.scrollIntoView({
                behavior: reducedMotion ? "auto" : "smooth",
                block: "start",
              });
              setActiveId(entry.id);
            }}
          >
            {entry.text}
          </a>
        </li>
      ))}
    </ol>
  );

  return (
    <>
      {/* Narrow screens collapse the outline so it does not push the body down. */}
      <Collapsible.Root className={cn("lg:hidden", className)}>
        <Collapsible.Trigger className="tone-focus group flex w-full items-center justify-between rounded-[var(--tone-radius-md)] border border-tone-border bg-tone-surface px-3 py-2 text-xs font-medium text-tone-ink-secondary transition-colors hover:bg-tone-hover hover:text-tone-ink">
          {t("reading.outline")}
          <ChevronDownIcon className="size-3.5 transition-transform group-aria-expanded:rotate-180" />
        </Collapsible.Trigger>
        <Collapsible.Panel className="pt-2">{list}</Collapsible.Panel>
      </Collapsible.Root>

      <nav
        aria-label={t("reading.outline")}
        className={cn(
          "tone-scrollbar hidden max-h-[70vh] overflow-y-auto lg:block sticky top-24",
          className,
        )}
      >
        {list}
      </nav>
    </>
  );
}
