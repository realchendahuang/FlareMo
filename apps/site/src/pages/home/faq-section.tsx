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

      <div className="max-w-3xl divide-y divide-tone-border border-y border-tone-border">
        {items.map((item) => (
          <details
            className="group [&_summary::-webkit-details-marker]:hidden"
            key={item.q}
          >
            <summary className="tone-focus flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-[var(--tone-radius-sm)] py-4 text-[length:var(--tone-text-base)] font-medium text-tone-ink transition-colors duration-[var(--tone-dur-micro)] hover:text-tone-ink-secondary">
              <span>{item.q}</span>
              <ChevronDown
                aria-hidden="true"
                className="size-4 shrink-0 text-tone-ink-secondary transition-transform duration-[var(--tone-dur-control)] ease-[var(--tone-ease-out)] group-open:rotate-180"
              />
            </summary>
            <p className="pb-5 text-[length:var(--tone-text-caption)] leading-[var(--tone-leading-normal)] text-tone-ink-secondary">
              {item.a}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}
