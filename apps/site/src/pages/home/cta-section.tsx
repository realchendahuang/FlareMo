import { ArrowRight, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getLocalizedPath, type SupportedLocale } from "@/lib/seo";

/* ============================================================
   7. 底部行动召唤区
   ============================================================ */

export function CtaSection({
  heading,
  subtitle,
  buttonText,
  secondaryCta,
  locale,
}: {
  heading: string;
  subtitle: string;
  buttonText: string;
  secondaryCta: string;
  locale: SupportedLocale;
}) {
  return (
    <section className="container-x">
      <div className="tone-card relative overflow-hidden rounded-[var(--tone-radius-xl)] bg-tone-surface p-8 text-center shadow-[var(--tone-shadow-border),var(--tone-shadow-card)] sm:p-12 md:p-16">
        <div className="relative z-10 mx-auto max-w-2xl space-y-5">
          <h2 className="text-balance text-[length:var(--tone-text-3xl)] font-semibold tracking-[var(--tone-tracking-display)] text-tone-ink sm:text-[length:var(--tone-text-display-sm)]">
            {heading}
          </h2>
          <p className="mx-auto max-w-xl text-pretty text-[length:var(--tone-text-base)] leading-[var(--tone-leading-normal)] text-tone-ink-secondary">
            {subtitle}
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-4">
            <Button
              render={<a href={getLocalizedPath("/docs/deploy", locale)} />}
              size="lg"
              variant="default"
              className="rounded-[var(--tone-radius-pill)]"
            >
              <span>{buttonText}</span>
              <ArrowRight className="tone-rtl-flip size-4 rtl:-rotate-180" />
            </Button>
            <Button
              render={
                <a
                  href="https://github.com/realchendahuang/FlareMo"
                  rel="noopener noreferrer"
                  target="_blank"
                />
              }
              size="lg"
              variant="secondary"
              className="rounded-[var(--tone-radius-pill)]"
            >
              <span>{secondaryCta}</span>
              <ExternalLink className="size-3.5 text-tone-ink-muted" />
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
