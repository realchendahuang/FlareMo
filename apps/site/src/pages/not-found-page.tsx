import { Link, useLocation } from "@tanstack/react-router";
import { ArrowRight, BookOpen } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NOT_FOUND_COPY } from "@/content/not-found-i18n";
import { getLocaleFromPath, getLocalizedPath } from "@/lib/seo";

export function NotFoundPage() {
  const { pathname } = useLocation();
  const locale = getLocaleFromPath(pathname);
  const copy = NOT_FOUND_COPY[locale] ?? NOT_FOUND_COPY.en;

  return (
    <div className="tone-empty-state container-x flex min-h-[60vh] flex-col items-center justify-center py-20 text-center">
      <Badge variant="secondary" className="font-sans tone-tabular">
        {copy.eyebrow}
      </Badge>
      <h1 className="mt-4 max-w-2xl text-balance text-[length:var(--tone-text-3xl)] font-semibold tracking-[var(--tone-tracking-display)] text-tone-ink sm:text-[length:var(--tone-text-display-sm)]">
        {copy.title}
      </h1>
      <p className="mt-4 max-w-xl text-pretty text-[length:var(--tone-text-base)] leading-[var(--tone-leading-normal)] text-tone-ink-secondary">
        {copy.description}
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Button
          render={<Link to={getLocalizedPath("/", locale)} />}
          variant="default"
          className="rounded-[var(--tone-radius-pill)]"
        >
          <span>{copy.homeCta}</span>
          <ArrowRight className="tone-rtl-flip size-4 rtl:-rotate-180" />
        </Button>
        <Button
          render={<Link to={getLocalizedPath("/docs", locale)} />}
          variant="secondary"
          className="rounded-[var(--tone-radius-pill)]"
        >
          <BookOpen className="size-4 text-tone-ink-secondary" />
          <span>{copy.docsCta}</span>
        </Button>
      </div>
    </div>
  );
}
