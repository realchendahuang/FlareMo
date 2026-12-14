import {
  Link,
  useLoaderData,
  useLocation,
  useParams,
} from "@tanstack/react-router";
import { ChevronDown, ChevronLeft } from "lucide-react";
import { useMemo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "@/components/ui/button";
import { docPath, getDocNavGroups } from "@/content/docs-nav";
import {
  type DocEntry,
  type DocMeta,
  listDocs,
} from "@/lib/docs-source.generated";
import {
  getLocaleFromPath,
  getLocalizedPath,
  type SupportedLocale,
} from "@/lib/seo";
import { cn } from "@/lib/utils";

const markdownComponents: Components = {
  // A non-leading H1 is still meaningful content; keep it as a heading while
  // avoiding a second level-one heading when a document repeats its title.
  h1: ({ children }) => <h2>{children}</h2>,
  table: ({ children }) => (
    <div className="prose-table-scroll">
      <table>{children}</table>
    </div>
  ),
};

function removeDuplicateLeadingTitle(markdown: string, title: string) {
  const lines = markdown.split(/\r?\n/);
  const firstContentLine = lines.findIndex((line) => line.trim().length > 0);
  if (firstContentLine < 0) return markdown;

  const firstLine = lines[firstContentLine];
  if (!/^#(?!#)\s+/.test(firstLine)) return markdown;

  const heading = firstLine
    .replace(/^#\s+/, "")
    .replace(/\s+#+\s*$/, "")
    .trim();
  if (heading !== title.trim()) return markdown;

  lines.splice(firstContentLine, 1);
  return lines.join("\n");
}

function DocsNav({
  allDocs,
  groups,
  locale,
  slug,
}: {
  allDocs: DocMeta[];
  groups: ReturnType<typeof getDocNavGroups>;
  locale: SupportedLocale;
  slug: string;
}) {
  return (
    <nav
      aria-label={locale === "zh" ? "文档目录" : "Documentation"}
      className="space-y-5"
    >
      {groups.map((group) => {
        const docsInGroup = allDocs.filter((d) => d.group === group.id);
        if (docsInGroup.length === 0) return null;
        return (
          <div key={group.id} className="space-y-1.5">
            <div className="px-2.5 text-[length:var(--tone-text-xs)] font-semibold text-tone-ink-muted">
              {group.label}
            </div>
            <ul className="space-y-0.5">
              {docsInGroup.map((d) => {
                const isActive = d.slug === slug;
                return (
                  <li key={d.slug}>
                    <Link
                      className={cn(
                        "tone-nav-item tone-focus block rounded-[var(--tone-radius-sm)] px-2.5 py-1.5 text-[length:var(--tone-text-sm)] transition-colors duration-[var(--tone-dur-instant)]",
                        isActive
                          ? "bg-tone-surface font-medium text-tone-ink shadow-[var(--tone-shadow-border),var(--tone-shadow-xs)]"
                          : "font-normal text-tone-ink-secondary hover:bg-tone-hover hover:text-tone-ink",
                      )}
                      to={docPath(d.slug, locale)}
                    >
                      {d.title}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

export function DocsDetailPage() {
  const { pathname } = useLocation();
  const { slug: routeSlug } = useParams({ strict: false }) as { slug?: string };
  const locale = getLocaleFromPath(pathname);
  const docLocale = locale === "zh" ? "zh-CN" : "en-US";
  const slug = routeSlug ?? "";

  const { doc } = useLoaderData({ strict: false }) as {
    doc: DocEntry | null;
  };
  const allDocs = useMemo(() => listDocs(docLocale), [docLocale]);
  const groups = useMemo(() => getDocNavGroups(locale), [locale]);
  const markdownBody = useMemo(
    () => (doc ? removeDuplicateLeadingTitle(doc.body, doc.title) : ""),
    [doc],
  );

  if (!doc) {
    return (
      <div className="tone-empty-state container-x py-20 text-center">
        <h1 className="text-[length:var(--tone-text-2xl)] font-semibold tracking-[var(--tone-tracking-heading)] text-tone-ink">
          {locale === "zh" ? "文档不存在" : "Document not found"}
        </h1>
        <p className="mt-2 text-[length:var(--tone-text-base)] text-tone-ink-secondary">
          {locale === "zh"
            ? "未找到对应文档，请返回文档总览查看。"
            : "This document does not exist. Return to the docs overview."}
        </p>
        <div className="mt-6">
          <Button
            render={<Link to={getLocalizedPath("/docs", locale)} />}
            variant="secondary"
            className="rounded-[var(--tone-radius-pill)]"
          >
            <ChevronLeft className="tone-rtl-flip size-4 rtl:-rotate-180" />
            <span>{locale === "zh" ? "回到文档总览" : "Back to docs"}</span>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="container-x grid gap-10 py-10 md:py-14 lg:grid-cols-[15rem_1fr]">
      {/* 侧边导航栏 */}
      <aside className="tone-vt-persist-sidebar space-y-6 lg:sticky lg:top-20 lg:self-start">
        <Link
          className="tone-focus inline-flex items-center gap-1 rounded-[var(--tone-radius-sm)] text-[length:var(--tone-text-sm)] font-medium text-tone-ink-secondary transition-colors duration-[var(--tone-dur-micro)] hover:text-tone-ink"
          to={getLocalizedPath("/docs", locale)}
        >
          <ChevronLeft className="tone-rtl-flip size-3.5 rtl:-rotate-180" />
          <span>{locale === "zh" ? "文档总览" : "Docs Overview"}</span>
        </Link>

        <details
          className="tone-card group rounded-[var(--tone-radius-lg)] bg-tone-surface lg:hidden"
          key={`${locale}:${slug}`}
        >
          <summary className="tone-focus flex cursor-pointer list-none items-center justify-between gap-3 rounded-[var(--tone-radius-lg)] px-3.5 py-2.5 text-[length:var(--tone-text-caption)] font-medium text-tone-ink [&::-webkit-details-marker]:hidden">
            <span>{locale === "zh" ? "文档目录" : "Documentation"}</span>
            <ChevronDown className="size-4 text-tone-ink-secondary transition-transform duration-[var(--tone-dur-control)] group-open:rotate-180" />
          </summary>
          <div className="border-t border-tone-border px-3 pb-3 pt-3">
            <DocsNav
              allDocs={allDocs}
              groups={groups}
              locale={locale}
              slug={slug}
            />
          </div>
        </details>

        <div className="hidden lg:block">
          <DocsNav
            allDocs={allDocs}
            groups={groups}
            locale={locale}
            slug={slug}
          />
        </div>
      </aside>

      {/* 文档主体内容。
          正文只有中文原文与英文两个来源，而页面 <html lang> 跟随界面语言
          （ja/ko/fr/…）。把正文自身的语言标出来，字形与读屏才按内容走：
          中文原文用中文字形，英文译文用拉丁字形——否则日/韩/阿语页面上的
          英文正文会被 Han 字体族接管，中文原文又会被日韩字面重塑。 */}
      <article
        className="min-w-0"
        lang={locale === "zh" || doc.fallbackFromZh ? "zh-CN" : "en-US"}
      >
        {doc.fallbackFromZh ? (
          <div className="mb-6 rounded-[var(--tone-radius-md)] bg-tone-subtle px-4 py-3 text-[length:var(--tone-text-caption)] text-tone-ink-secondary shadow-[var(--tone-shadow-border)]">
            {locale === "zh"
              ? "本页内容为中文原文；尚未翻译为英文。"
              : "This document is shown in its original Chinese; an English translation is pending."}
          </div>
        ) : null}

        <header className="mb-8 space-y-2 border-b border-tone-border pb-6">
          <div className="text-[length:var(--tone-text-sm)] font-medium text-tone-ink-muted">
            {groups.find((g) => g.id === doc.group)?.label}
          </div>
          <h1 className="text-[length:var(--tone-text-3xl)] font-semibold tracking-[var(--tone-tracking-display)] text-tone-ink sm:text-[length:var(--tone-text-display-sm)]">
            {doc.title}
          </h1>
        </header>

        <div className="prose-doc">
          <ReactMarkdown
            components={markdownComponents}
            remarkPlugins={[remarkGfm]}
          >
            {markdownBody}
          </ReactMarkdown>
        </div>
      </article>
    </div>
  );
}
