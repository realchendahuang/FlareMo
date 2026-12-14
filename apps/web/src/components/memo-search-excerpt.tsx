import { buildSearchExcerpt, splitHighlightedText } from "@/lib/search";

export function MemoSearchExcerpt({
  content,
  query,
}: {
  content: string;
  query: string;
}) {
  const excerpt = buildSearchExcerpt(content, query);
  if (!excerpt) return null;

  return (
    <p
      className="mt-2 rounded-[var(--tone-radius-sm)] bg-tone-subtle px-2.5 py-1.5 text-sm leading-5 text-tone-ink-muted"
      data-testid="memo-search-excerpt"
    >
      {splitHighlightedText(excerpt.text, excerpt.terms).map(
        ({ key, text, highlighted }) =>
          highlighted ? (
            <mark
              className="rounded-[var(--tone-radius-sm)] bg-tone-accent-soft px-0.5 font-medium text-tone-ink"
              key={key}
            >
              {text}
            </mark>
          ) : (
            <span key={key}>{text}</span>
          ),
      )}
    </p>
  );
}
