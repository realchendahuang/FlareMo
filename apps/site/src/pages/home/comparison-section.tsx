import { COMP_DIMENSIONS, COMP_HEADERS } from "@/content/comparison-i18n";
import type { SupportedLocale } from "@/lib/seo";

/* ============================================================
   4. 三方对比矩阵
   ============================================================ */

export function ComparisonSection({
  heading,
  rows,
  locale,
}: {
  heading: string;
  rows: Array<{ label: string; cloudflare: string; nas: string; vps: string }>;
  locale: SupportedLocale;
}) {
  const headers = COMP_HEADERS[locale] || COMP_HEADERS.en;

  return (
    <section id="comparison" className="container-x space-y-8 scroll-mt-20">
      <div className="max-w-2xl">
        <h2 className="text-[length:var(--tone-text-2xl)] font-semibold tracking-[var(--tone-tracking-display)] text-tone-ink sm:text-[length:var(--tone-text-3xl)]">
          {heading}
        </h2>
      </div>

      {/* 窄屏：逐条扁平列表，避免卡片套娃和三列表格被裁掉半列 */}
      <div className="tone-card divide-y divide-tone-border overflow-hidden md:hidden">
        {rows.map((row) => (
          <article className="space-y-2.5 p-4" key={row.label}>
            <h3 className="text-[length:var(--tone-text-sm)] font-semibold text-tone-ink">
              {row.label}
            </h3>
            <dl className="space-y-1.5 text-[length:var(--tone-text-caption)]">
              <div className="flex gap-2">
                <dt className="w-28 shrink-0 text-[length:var(--tone-text-sm)] font-semibold text-tone-ink">
                  {headers.flaremo}
                </dt>
                <dd className="font-medium text-tone-ink">{row.cloudflare}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="w-28 shrink-0 text-[length:var(--tone-text-sm)] font-medium text-tone-ink-muted">
                  {headers.nas}
                </dt>
                <dd className="text-tone-ink-secondary">{row.nas}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="w-28 shrink-0 text-[length:var(--tone-text-sm)] font-medium text-tone-ink-muted">
                  {headers.vps}
                </dt>
                <dd className="text-tone-ink-secondary">{row.vps}</dd>
              </div>
            </dl>
          </article>
        ))}
      </div>

      {/* 桌面：四列表格 */}
      <div className="tone-card hidden overflow-hidden md:block">
        <table className="tone-table w-full text-[length:var(--tone-text-caption)]">
          <thead>
            <tr className="border-b border-tone-border bg-tone-subtle text-start text-[length:var(--tone-text-sm)] text-tone-ink-secondary">
              <th className="px-5 py-3.5 font-medium">
                {COMP_DIMENSIONS[locale] || COMP_DIMENSIONS.en}
              </th>
              <th className="bg-tone-accent-soft px-5 py-3.5 font-semibold text-tone-ink">
                {headers.flaremo}
              </th>
              <th className="px-5 py-3.5 font-medium">{headers.nas}</th>
              <th className="px-5 py-3.5 font-medium">{headers.vps}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-tone-border">
            {rows.map((row) => (
              <tr
                className="transition-colors duration-[var(--tone-dur-instant)] hover:bg-tone-hover"
                key={row.label}
              >
                <th className="px-5 py-4 text-start align-top font-medium text-tone-ink whitespace-nowrap">
                  {row.label}
                </th>
                <td className="bg-tone-subtle px-5 py-4 align-top font-medium text-tone-ink">
                  {row.cloudflare}
                </td>
                <td className="px-5 py-4 align-top font-normal text-tone-ink-secondary">
                  {row.nas}
                </td>
                <td className="px-5 py-4 align-top font-normal text-tone-ink-secondary">
                  {row.vps}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
