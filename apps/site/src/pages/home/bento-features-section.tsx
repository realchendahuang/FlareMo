import { Bot, type LucideIcon } from "lucide-react";
import { RevealGroup, RevealItem } from "@/components/motion";
import { Badge } from "@/components/ui/badge";

/* ============================================================
   2. Bento 核心特性网格
   ============================================================ */

/** 7 项在 6 列网格里的宽度节奏：2+3+2，避免最后一行孤零零一张卡。 */
const SPANS = [
  "lg:col-span-3",
  "lg:col-span-3",
  "lg:col-span-2",
  "lg:col-span-2",
  "lg:col-span-2",
  "lg:col-span-3",
  "lg:col-span-3",
];

export function BentoFeatures({
  badge,
  heading,
  subtitle,
  items,
  icons,
}: {
  badge: string;
  heading: string;
  subtitle: string;
  items: Array<{ title: string; description: string }>;
  icons: LucideIcon[];
}) {
  return (
    <section id="features" className="container-x space-y-10 scroll-mt-20">
      <div className="max-w-2xl space-y-2.5">
        <Badge variant="secondary">{badge}</Badge>
        <h2 className="text-[length:var(--tone-text-2xl)] font-semibold tracking-[var(--tone-tracking-display)] text-tone-ink sm:text-[length:var(--tone-text-3xl)]">
          {heading}
        </h2>
        <p className="text-[length:var(--tone-text-base)] text-tone-ink-secondary leading-[var(--tone-leading-normal)]">
          {subtitle}
        </p>
      </div>

      <RevealGroup
        stagger={0.05}
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6"
      >
        {items.map((item, idx) => {
          const Icon = icons[idx] ?? Bot;
          return (
            <RevealItem
              key={item.title}
              className={SPANS[idx] ?? "lg:col-span-2"}
            >
              <div className="tone-card flex h-full flex-col p-6">
                <div className="icon-dock flex size-9 items-center justify-center text-tone-ink">
                  <Icon className="size-4" />
                </div>
                <h3 className="mt-4 text-[length:var(--tone-text-base)] font-semibold tracking-[var(--tone-tracking-heading)] text-tone-ink">
                  {item.title}
                </h3>
                <p className="mt-2 text-[length:var(--tone-text-caption)] leading-[var(--tone-leading-normal)] text-tone-ink-secondary">
                  {item.description}
                </p>
              </div>
            </RevealItem>
          );
        })}
      </RevealGroup>
    </section>
  );
}
