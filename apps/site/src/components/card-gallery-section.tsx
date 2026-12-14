import { ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  CARD_IMAGES,
  getCardGalleryContent,
} from "@/content/card-gallery-i18n";
import { getLocalizedPath, type SupportedLocale } from "@/lib/seo";

/**
 * Share-card gallery: the five built-in cards at their real 340×420 aspect,
 * captioned, with one line explaining the plugin model and a link into the
 * plugin docs. Previews are static PNGs captured from the running app, so the
 * section stays honest about what the cards actually look like.
 */
export function CardGallerySection({ locale }: { locale: SupportedLocale }) {
  const content = getCardGalleryContent(locale);

  return (
    <section id="cards" className="container-x space-y-8 scroll-mt-20">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl space-y-2.5">
          <Badge variant="secondary">{content.badge}</Badge>
          <h2 className="text-[length:var(--tone-text-2xl)] font-semibold tracking-[var(--tone-tracking-display)] text-tone-ink sm:text-[length:var(--tone-text-3xl)]">
            {content.heading}
          </h2>
          <p className="text-[length:var(--tone-text-base)] leading-[var(--tone-leading-normal)] text-tone-ink-secondary">
            {content.subtitle}
          </p>
        </div>
        <Button
          className="shrink-0 self-start rounded-[var(--tone-radius-pill)] sm:self-auto"
          variant="outline"
          render={<a href={getLocalizedPath(content.ctaHref, locale)} />}
        >
          <span>{content.cta}</span>
          <ArrowRight
            data-icon="inline-end"
            className="tone-rtl-flip size-4 rtl:-rotate-180"
          />
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {content.cards.map((card, index) => (
          <figure key={card.name} className="flex flex-col gap-3">
            <div className="tone-card overflow-hidden rounded-[var(--tone-radius-lg)] bg-tone-surface shadow-[var(--tone-shadow-border),var(--tone-shadow-card)]">
              <img
                alt={card.name}
                className="aspect-[17/21] w-full object-cover"
                decoding="async"
                height={420}
                // Keep this lazy: React 19 hoists a preload for imgs that carry
                // fetchPriority, which made below-the-fold card PNGs compete
                // with the hero for bandwidth (LCP regression).
                loading="lazy"
                src={CARD_IMAGES[index] ?? CARD_IMAGES[0]}
                width={340}
              />
            </div>
            <figcaption className="space-y-0.5">
              <p className="text-[length:var(--tone-text-caption)] font-semibold text-tone-ink">
                {card.name}
              </p>
              <p className="text-[length:var(--tone-text-caption)] leading-[var(--tone-leading-normal)] text-tone-ink-secondary">
                {card.caption}
              </p>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
