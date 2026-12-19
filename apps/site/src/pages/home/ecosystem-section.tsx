import { Radio, Smartphone, Sparkles, Zap } from "lucide-react";
import { ECOSYSTEM_CONTENT } from "@/content/ecosystem-i18n";
import type { SupportedLocale } from "@/lib/seo";

/* ============================================================
   5. 多端生态与无缝兼容展示
   ============================================================ */

const ECOSYSTEM_ICONS = [Smartphone, Radio, Sparkles, Zap];

export function EcosystemSection({ locale }: { locale: SupportedLocale }) {
  const content = ECOSYSTEM_CONTENT[locale] || ECOSYSTEM_CONTENT.en;

  return (
    <section id="ecosystem" className="container-x space-y-8 scroll-mt-20">
      <div className="max-w-2xl">
        <h2 className="text-[length:var(--tone-text-2xl)] font-semibold tracking-[var(--tone-tracking-display)] text-tone-ink sm:text-[length:var(--tone-text-3xl)]">
          {content.heading}
        </h2>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {content.clients.map((c, idx) => {
          const Icon = ECOSYSTEM_ICONS[idx] ?? Sparkles;
          return (
            <div
              key={c.title}
              className="tone-card flex flex-col justify-between p-5"
            >
              <div>
                <Icon
                  aria-hidden="true"
                  className="size-[18px] text-tone-ink-secondary"
                />
                <h3 className="mt-4 text-[length:var(--tone-text-base)] font-semibold tracking-[var(--tone-tracking-heading)] text-tone-ink">
                  {c.title}
                </h3>
                <p className="mt-1.5 text-[length:var(--tone-text-caption)] leading-[var(--tone-leading-normal)] text-tone-ink-secondary">
                  {c.desc}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
