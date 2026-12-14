import { Link, useLocation } from "@tanstack/react-router";
import { ChevronRight, FileText } from "lucide-react";
import { useMemo } from "react";
import { Reveal } from "@/components/motion";
import { docPath, getDocNavGroups } from "@/content/docs-nav";
import { listDocs } from "@/lib/docs-source.generated";
import { getLocaleFromPath, type SupportedLocale } from "@/lib/seo";

const HEADINGS: Record<SupportedLocale, string> = {
  en: "Documentation",
  zh: "文档总览",
  ja: "ドキュメント総覧",
  fr: "Documentation",
  es: "Documentación",
  ko: "문서 개요",
  ru: "Обзор документации",
  ar: "نظرة عامة على المستندات",
};

export function DocsIndexPage() {
  const { pathname } = useLocation();
  const locale = getLocaleFromPath(pathname);
  const docLocale = locale === "zh" ? "zh-CN" : "en-US";
  const docs = useMemo(() => listDocs(docLocale), [docLocale]);
  const groups = useMemo(() => getDocNavGroups(locale), [locale]);

  return (
    <div className="container-x space-y-10 py-12 md:py-16">
      <Reveal>
        <header className="space-y-3">
          <h1 className="text-[length:var(--tone-text-3xl)] font-semibold tracking-[var(--tone-tracking-display)] text-tone-ink sm:text-[length:var(--tone-text-display-sm)]">
            {HEADINGS[locale] || HEADINGS.en}
          </h1>
          <p className="max-w-xl text-[length:var(--tone-text-base)] leading-[var(--tone-leading-normal)] text-tone-ink-secondary">
            {locale === "zh"
              ? "架构设计、部署手册、开放 API 与兼容性参考。"
              : "Architecture guides, deployment runbooks, and API reference."}
          </p>
        </header>
      </Reveal>

      <div className="space-y-10">
        {groups.map((group) => {
          const docsInGroup = docs.filter((d) => d.group === group.id);
          if (docsInGroup.length === 0) return null;
          return (
            <section key={group.id} className="space-y-3">
              <h2 className="text-[length:var(--tone-text-sm)] font-semibold text-tone-ink-muted">
                {group.label}
              </h2>
              <div className="tone-card overflow-hidden divide-y divide-tone-border">
                {docsInGroup.map((doc) => (
                  <Link
                    className="tone-focus group flex items-center justify-between gap-4 px-5 py-4 transition-colors duration-[var(--tone-dur-micro)] hover:bg-tone-hover"
                    key={doc.slug}
                    to={docPath(doc.slug, locale)}
                  >
                    <div className="flex items-center gap-3">
                      <div className="icon-dock flex size-8 shrink-0 items-center justify-center text-tone-ink">
                        <FileText className="size-4" />
                      </div>
                      <div className="text-[length:var(--tone-text-caption)] font-medium tracking-[var(--tone-tracking-heading)] text-tone-ink">
                        {doc.title}
                      </div>
                    </div>
                    <ChevronRight className="tone-rtl-flip size-4 text-tone-ink-faint transition-[transform,color] duration-[var(--tone-dur-micro)] group-hover:translate-x-0.5 group-hover:text-tone-ink rtl:-rotate-180 rtl:group-hover:-translate-x-0.5" />
                  </Link>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
