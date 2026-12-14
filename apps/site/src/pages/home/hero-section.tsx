import { ArrowRight, ExternalLink } from "lucide-react";
import { PopIn, Reveal } from "@/components/motion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { HomeContent } from "@/content/copy";
import { getLocalizedPath, type SupportedLocale } from "@/lib/seo";

/* ============================================================
   1. Hero 区块
   ============================================================ */

export function Hero({
  locale,
  home,
}: {
  locale: SupportedLocale;
  home: HomeContent;
}) {
  return (
    <section className="relative pt-12 md:pt-20">
      <div className="container-x space-y-10">
        <div className="space-y-6 text-center">
          <PopIn className="inline-flex">
            <Badge
              variant="secondary"
              className="px-3.5 py-1 text-[length:var(--tone-text-xs)] font-medium text-tone-ink-secondary shadow-[var(--tone-shadow-xs)]"
            >
              {home.heroEyebrow}
            </Badge>
          </PopIn>

          {/* Headline: 两行都允许自然换行（text-balance 让断行均匀），
              不再锁 nowrap——EN/FR 等长句在 640px 以上会超出容器被裁切。 */}
          <Reveal delay={0.04}>
            <h1 className="mx-auto max-w-4xl text-balance text-[length:var(--tone-text-display-lg)] font-semibold tracking-[var(--tone-tracking-display)] text-tone-ink leading-[1.12]">
              <span className="block">{home.heroTitleLine1}</span>
              <span className="mt-1.5 block text-tone-ink-secondary sm:mt-2.5">
                {home.heroTitleLine2}
              </span>
            </h1>
          </Reveal>

          <Reveal delay={0.08}>
            <p className="mx-auto max-w-2xl text-pretty text-[length:var(--tone-text-base)] text-tone-ink-secondary sm:text-[length:var(--tone-text-lg)] leading-[var(--tone-leading-normal)]">
              {home.heroSubtitle}
            </p>
          </Reveal>

          <Reveal delay={0.12}>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Button
                render={<a href={getLocalizedPath("/docs/deploy", locale)} />}
                size="lg"
                variant="default"
                className="rounded-[var(--tone-radius-pill)]"
              >
                <span>{home.primaryCta}</span>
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
                <span>{home.secondaryCta}</span>
                <ExternalLink className="size-3.5 text-tone-ink-muted" />
              </Button>
            </div>
          </Reveal>
        </div>

        {/* 事实横条：只报可核对的免费配额与部署耗时，不做百分比承诺 */}
        <Reveal delay={0.16}>
          <dl className="mx-auto grid max-w-4xl grid-cols-2 gap-y-7 border-y border-tone-border py-7 text-center sm:grid-cols-4 sm:divide-x sm:divide-tone-border">
            {home.heroFacts.map((fact) => (
              <div key={fact.label} className="px-2 sm:px-4">
                <dt className="text-[length:var(--tone-text-sm)] font-medium text-tone-ink-muted">
                  {fact.label}
                </dt>
                <dd
                  className="font-sans tone-tabular mt-1.5 text-[length:var(--tone-text-2xl)] font-semibold tracking-[var(--tone-tracking-heading)] text-tone-ink"
                  dir="ltr"
                >
                  {fact.value}
                </dd>
                <dd className="mt-0.5 text-[length:var(--tone-text-sm)] text-tone-ink-secondary">
                  {fact.detail}
                </dd>
              </div>
            ))}
          </dl>
        </Reveal>
      </div>
    </section>
  );
}
