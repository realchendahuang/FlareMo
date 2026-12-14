import { ChevronDown } from "lucide-react";

/* ============================================================
   6. FAQ 手风琴常见问题
   ============================================================ */

export function FaqSection({
  heading,
  items,
}: {
  heading: string;
  items: Array<{ q: string; a: string }>;
}) {
  return (
    <section id="faq" className="container-x space-y-8 scroll-mt-20">
      <div className="max-w-2xl space-y-2">
        <h2 className="text-[length:var(--tone-text-2xl)] font-semibold tracking-[var(--tone-tracking-display)] text-tone-ink sm:text-[length:var(--tone-text-3xl)]">
          {heading}
        </h2>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {items.map((item) => (
          <details
            className="tone-card group p-5 transition-[box-shadow] duration-[var(--tone-dur-control)] ease-[var(--tone-ease-out)] open:shadow-[var(--tone-shadow-border),var(--tone-shadow-md)] cursor-pointer [&_summary::-webkit-details-marker]:hidden"
            key={item.q}
          >
            <summary className="tone-focus flex list-none items-center justify-between gap-3 rounded-[var(--tone-radius-sm)] text-[length:var(--tone-text-base)] font-medium text-tone-ink">
              <span>{item.q}</span>
              <span className="flex size-7 shrink-0 items-center justify-center rounded-[var(--tone-radius-pill)] bg-tone-subtle text-tone-ink-secondary transition-transform duration-[var(--tone-dur-control)] ease-[var(--tone-ease-out)] group-open:rotate-180">
                <ChevronDown className="size-4" />
              </span>
            </summary>
            <p className="mt-3 border-t border-tone-border pt-3 text-[length:var(--tone-text-caption)] leading-[var(--tone-leading-normal)] text-tone-ink-secondary">
              {item.a}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}
