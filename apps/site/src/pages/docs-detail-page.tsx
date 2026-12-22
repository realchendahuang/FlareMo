import {
  Link,
  useLoaderData,
  useLocation,
  useParams,
} from "@tanstack/react-router";
import { ChevronDown, ChevronLeft } from "lucide-react";
import { useMemo, useRef } from "react";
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

const DOCS_UI: Record<
  SupportedLocale,
  {
    navLabel: string;
    overview: string;
    notFoundTitle: string;
    notFoundDesc: string;
    backToDocs: string;
    fallbackNotice: string;
  }
> = {
  zh: {
    navLabel: "文档目录",
    overview: "文档总览",
    notFoundTitle: "文档不存在",
    notFoundDesc: "未找到对应文档，请返回文档总览查看。",
    backToDocs: "回到文档总览",
    fallbackNotice: "本页内容为中文原文；尚未翻译为英文。",
  },
  en: {
    navLabel: "Documentation",
    overview: "Docs Overview",
    notFoundTitle: "Document not found",
    notFoundDesc: "This document does not exist. Return to the docs overview.",
    backToDocs: "Back to docs",
    fallbackNotice:
      "This document is shown in its original Chinese; an English translation is pending.",
  },
  ja: {
    navLabel: "ドキュメント目次",
    overview: "ドキュメント総覧",
    notFoundTitle: "ドキュメントが見つかりません",
    notFoundDesc:
      "該当するドキュメントはありません。総覧ページにお戻りください。",
    backToDocs: "総覧へ戻る",
    fallbackNotice:
      "このページは中国語の原文を表示しています。英語翻訳は準備中です。",
  },
  fr: {
    navLabel: "Sommaire",
    overview: "Aperçu des docs",
    notFoundTitle: "Document introuvable",
    notFoundDesc:
      "Ce document n'existe pas. Revenez à l'aperçu de la documentation.",
    backToDocs: "Retour à la documentation",
    fallbackNotice:
      "Ce document est affiché dans son chinois d'origine ; une traduction anglaise est en attente.",
  },
  es: {
    navLabel: "Índice",
    overview: "Resumen de docs",
    notFoundTitle: "Documento no encontrado",
    notFoundDesc:
      "Este documento no existe. Vuelve al resumen de documentación.",
    backToDocs: "Volver a los docs",
    fallbackNotice:
      "Este documento se muestra en su chino original; la traducción al inglés está pendiente.",
  },
  ko: {
    navLabel: "문서 목차",
    overview: "문서 개요",
    notFoundTitle: "문서를 찾을 수 없습니다",
    notFoundDesc: "해당 문서가 존재하지 않습니다. 문서 개요로 돌아가세요.",
    backToDocs: "문서 개요로",
    fallbackNotice:
      "이 문서는 중국어 원문으로 표시됩니다. 영어 번역이 준비 중입니다.",
  },
  ru: {
    navLabel: "Оглавление",
    overview: "Обзор документации",
    notFoundTitle: "Документ не найден",
    notFoundDesc:
      "Такого документа не существует. Вернитесь к обзору документации.",
    backToDocs: "К обзору документации",
    fallbackNotice:
      "Документ показан на языке оригинала (китайский); перевод на английский готовится.",
  },
  ar: {
    navLabel: "فهرس المستندات",
    overview: "نظرة عامة",
    notFoundTitle: "المستند غير موجود",
    notFoundDesc: "هذا المستند غير موجود. عُد إلى نظرة عامة على المستندات.",
    backToDocs: "العودة إلى المستندات",
    fallbackNotice:
      "يُعرض هذا المستند بنصه الصيني الأصلي؛ الترجمة الإنجليزية قيد الإعداد.",
  },
};

function DocsNav({
  allDocs,
  groups,
  locale,
  slug,
  navLabel,
  mobile = false,
}: {
  allDocs: DocMeta[];
  groups: ReturnType<typeof getDocNavGroups>;
  locale: SupportedLocale;
  slug: string;
  navLabel: string;
  mobile?: boolean;
}) {
  return (
    <nav aria-label={navLabel} className="space-y-5">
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
                      aria-current={isActive ? "page" : undefined}
                      className={cn(
                        "tone-nav-item tone-focus flex items-center rounded-[var(--tone-radius-sm)] px-2.5 text-[length:var(--tone-text-sm)] transition-colors duration-[var(--tone-dur-instant)]",
                        mobile ? "min-h-11 py-2" : "py-1.5",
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
  const { slug: routeSlug } = useParams({
    strict: false,
    select: (params) => ({ slug: params.slug }),
  });
  const locale = getLocaleFromPath(pathname);
  const ui = DOCS_UI[locale] ?? DOCS_UI.en;
  const docLocale = locale === "zh" ? "zh-CN" : "en-US";
  const slug = routeSlug ?? "";
  const mobileDetailsRef = useRef<HTMLDetailsElement>(null);

  const { doc } = useLoaderData({
    strict: false,
    select: (data) => data as { doc: DocEntry | null },
  });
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
          {ui.notFoundTitle}
        </h1>
        <p className="mt-2 text-[length:var(--tone-text-base)] text-tone-ink-secondary">
          {ui.notFoundDesc}
        </p>
        <div className="mt-6">
          <Button
            render={<Link to={getLocalizedPath("/docs", locale)} />}
            variant="secondary"
            className="rounded-[var(--tone-radius-pill)]"
          >
            <ChevronLeft className="tone-rtl-flip size-4 rtl:-rotate-180" />
            <span>{ui.backToDocs}</span>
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
          className="tone-focus inline-flex min-h-11 items-center gap-1 rounded-[var(--tone-radius-sm)] text-[length:var(--tone-text-sm)] font-medium text-tone-ink-secondary transition-colors duration-[var(--tone-dur-micro)] hover:text-tone-ink lg:min-h-0"
          to={getLocalizedPath("/docs", locale)}
        >
          <ChevronLeft className="tone-rtl-flip size-3.5 rtl:-rotate-180" />
          <span>{ui.overview}</span>
        </Link>

        <details
          ref={mobileDetailsRef}
          className="tone-card group rounded-[var(--tone-radius-lg)] bg-tone-surface lg:hidden"
          key={`${locale}:${slug}`}
          onKeyDown={(e) => {
            if (e.key === "Escape" && mobileDetailsRef.current?.open) {
              e.preventDefault();
              mobileDetailsRef.current.open = false;
            }
          }}
        >
          <summary className="tone-focus flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-[var(--tone-radius-lg)] px-3.5 py-2.5 text-[length:var(--tone-text-caption)] font-medium text-tone-ink [&::-webkit-details-marker]:hidden">
            <span>{ui.navLabel}</span>
            <ChevronDown className="size-4 text-tone-ink-secondary transition-transform duration-[var(--tone-dur-control)] group-open:rotate-180" />
          </summary>
          <div className="border-t border-tone-border px-3 pb-3 pt-3">
            <DocsNav
              allDocs={allDocs}
              groups={groups}
              locale={locale}
              slug={slug}
              navLabel={ui.navLabel}
              mobile
            />
          </div>
        </details>

        <div className="hidden lg:block">
          <DocsNav
            allDocs={allDocs}
            groups={groups}
            locale={locale}
            slug={slug}
            navLabel={ui.navLabel}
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
          <div className="mb-6 rounded-[var(--tone-radius-md)] bg-tone-subtle px-4 py-3 text-[length:var(--tone-text-caption)] text-tone-ink-secondary">
            {ui.fallbackNotice}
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
