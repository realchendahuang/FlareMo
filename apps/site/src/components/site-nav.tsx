import { Link } from "@tanstack/react-router";
import { Check, Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { SiteMark } from "@/components/site-mark";
import { useTheme } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  getLocalizedPath,
  getPathWithoutLocale,
  type Locale,
  normalizeLocale,
  type SupportedLocale,
} from "@/lib/seo";
import type { ThemeMode } from "@/lib/theme";
import { cn } from "@/lib/utils";

type NavItem = {
  to: string;
  label: string;
};

type SiteNavProps = {
  locale: Locale;
  currentPath: string;
};

const NAV_LABELS: Record<
  SupportedLocale,
  {
    home: string;
    features: string;
    ecosystem: string;
    docs: string;
    deploy: string;
    cloudflare: string;
    signIn: string;
  }
> = {
  zh: {
    home: "首页",
    features: "特性",
    ecosystem: "生态",
    docs: "文档",
    deploy: "快速部署",
    cloudflare: "Cloudflare ↗",
    signIn: "进入控制台",
  },
  en: {
    home: "Home",
    features: "Features",
    ecosystem: "Ecosystem",
    docs: "Docs",
    deploy: "Deploy",
    cloudflare: "Cloudflare ↗",
    signIn: "Console",
  },
  ja: {
    home: "ホーム",
    features: "特徴",
    ecosystem: "エコシステム",
    docs: "ドキュメント",
    deploy: "デプロイ",
    cloudflare: "Cloudflare ↗",
    signIn: "コンソール",
  },
  fr: {
    home: "Accueil",
    features: "Fonctions",
    ecosystem: "Écosystème",
    docs: "Docs",
    deploy: "Déployer",
    cloudflare: "Cloudflare ↗",
    signIn: "Console",
  },
  es: {
    home: "Inicio",
    features: "Funciones",
    ecosystem: "Ecosistema",
    docs: "Docs",
    deploy: "Desplegar",
    cloudflare: "Cloudflare ↗",
    signIn: "Consola",
  },
  ko: {
    home: "홈",
    features: "기능",
    ecosystem: "생태계",
    docs: "문서",
    deploy: "배포",
    cloudflare: "Cloudflare ↗",
    signIn: "콘솔",
  },
  ru: {
    home: "Главная",
    features: "Возможности",
    ecosystem: "Экосистема",
    docs: "Документация",
    deploy: "Развернуть",
    cloudflare: "Cloudflare ↗",
    signIn: "Консоль",
  },
  ar: {
    home: "الرئيسية",
    features: "المميزات",
    ecosystem: "المنظومة",
    docs: "المستندات",
    deploy: "النشر",
    cloudflare: "Cloudflare ↗",
    signIn: "لوحة التحكم",
  },
};

const THEME_OPTIONS: Array<{
  mode: ThemeMode;
  label: string;
  icon: typeof Sun;
}> = [
  { mode: "light", label: "浅色模式 / Light", icon: Sun },
  { mode: "dark", label: "深色模式 / Dark", icon: Moon },
  { mode: "system", label: "跟随系统 / System", icon: Monitor },
];

function ThemeToggle({ className }: { className?: string }) {
  const { mode, setMode } = useTheme();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        type="button"
        aria-label="切换主题 / Switch theme"
        className={cn(
          "tone-icon-btn tone-focus tone-touch-target inline-flex size-8 items-center justify-center text-tone-ink-secondary transition-colors duration-[var(--tone-dur-micro)] hover:bg-tone-hover hover:text-tone-ink cursor-pointer",
          className,
        )}
      >
        {mode === "light" && <Sun className="size-3.5 text-tone-ink" />}
        {mode === "dark" && <Moon className="size-3.5 text-tone-ink" />}
        {mode === "system" && (
          <Monitor className="size-3.5 text-tone-ink-secondary" />
        )}
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-40 p-1.5">
        <DropdownMenuLabel className="px-2 py-1 text-[length:var(--tone-text-xs)] text-tone-ink-muted font-medium">
          外观 / Theme
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {THEME_OPTIONS.map((opt) => {
          const isSelected = mode === opt.mode;
          const Icon = opt.icon;
          return (
            <DropdownMenuItem
              key={opt.mode}
              onClick={() => setMode(opt.mode)}
              className="flex items-center justify-between px-2.5 py-1.5 text-[length:var(--tone-text-sm)]"
            >
              <div className="flex items-center gap-2">
                <Icon
                  className={cn(
                    "size-3.5",
                    isSelected ? "text-tone-ink" : "text-tone-ink-secondary",
                  )}
                />
                <span
                  className={
                    isSelected
                      ? "font-medium text-tone-ink"
                      : "font-normal text-tone-ink-secondary"
                  }
                >
                  {opt.label.split(" / ")[0]}
                </span>
              </div>
              {isSelected && (
                <Check className="size-3.5 text-tone-ink shrink-0" />
              )}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function GithubIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={cn("fill-current", className)}
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
      />
    </svg>
  );
}

function CloudflareIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={cn("fill-current", className)}
    >
      <path d="M19.462 10.379c-.198-3.08-2.736-5.516-5.84-5.516-2.52 0-4.686 1.606-5.534 3.864a4.428 4.428 0 0 0-1.748-.357c-2.392 0-4.34 1.905-4.34 4.254 0 .341.042.673.12 1.002A4.27 4.27 0 0 0 0 17.653c0 2.373 1.956 4.301 4.354 4.301h15.228C21.936 21.954 24 19.92 24 17.433c0-2.434-1.972-4.43-4.538-4.508v-.031c0-.853-.133-1.68-.415-2.515z" />
    </svg>
  );
}

export function SiteNav({ locale, currentPath }: SiteNavProps) {
  const norm = normalizeLocale(locale);
  const labels = NAV_LABELS[norm];
  const homePath = getLocalizedPath("/", norm);
  const docsPath = getLocalizedPath("/docs", norm);
  const deployPath = getLocalizedPath("/docs/deploy", norm);

  const [currentHash, setCurrentHash] = useState(
    typeof window !== "undefined" ? window.location.hash : "",
  );

  useEffect(() => {
    const onHashChange = () => setCurrentHash(window.location.hash);
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const items: NavItem[] = [
    { to: homePath, label: labels.home },
    { to: `${homePath}#features`, label: labels.features },
    { to: `${homePath}#ecosystem`, label: labels.ecosystem },
    { to: docsPath, label: labels.docs },
    { to: deployPath, label: labels.deploy },
  ];
  // 只让"最具体"的那一项高亮：/docs/deploy 不再同时点亮 Docs 与 Deploy。
  const activeIndex = resolveActiveNavIndex(items, currentPath, currentHash);

  return (
    <>
      {/* 顶栏常驻；采用浮层纯 CSS 玻璃（.tone-glass-bar），移动端二级导航随内容滚动 */}
      <header className="tone-glass-bar tone-vt-persist-header sticky top-0 z-[var(--tone-z-header)] border-b border-tone-border transition-colors duration-[var(--tone-dur-control)]">
        <div className="container-x relative flex h-14 items-center justify-between gap-4">
          {/* 左翼：品牌 Logo */}
          <div className="flex items-center justify-start shrink-0">
            <Link
              aria-label="FlareMo home"
              className="tone-focus flex items-center gap-2 rounded-[var(--tone-radius-sm)] text-tone-ink transition-opacity duration-[var(--tone-dur-micro)] hover:opacity-85"
              to={homePath}
            >
              <SiteMark iconSize="size-6" />
            </Link>
          </div>

          {/* 中翼：视口中心导航槽 */}
          <div className="hidden lg:flex absolute left-1/2 -translate-x-1/2 pointer-events-auto">
            <nav className="flex items-center justify-center gap-0.5 rounded-[var(--tone-radius-pill)] bg-tone-subtle p-1">
              {items.map((item, index) => {
                const active = index === activeIndex;
                return (
                  <a
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "tone-nav-item tone-focus rounded-[var(--tone-radius-pill)] px-3 py-1 text-[length:var(--tone-text-sm)] transition-[background-color,color,box-shadow] duration-[var(--tone-dur-micro)] whitespace-nowrap",
                      active
                        ? "bg-tone-surface text-tone-ink shadow-[var(--tone-shadow-border),var(--tone-shadow-xs)] font-medium"
                        : "font-normal text-tone-ink-secondary hover:text-tone-ink hover:bg-tone-hover",
                    )}
                    key={item.to}
                    href={item.to}
                  >
                    {item.label}
                  </a>
                );
              })}
            </nav>
          </div>

          {/* 右翼：工具胶囊与主 CTA */}
          <div className="flex items-center justify-end gap-2 shrink-0">
            <div className="inline-flex h-8 items-center rounded-[var(--tone-radius-pill)] border border-tone-border bg-tone-surface shadow-[var(--tone-shadow-xs)] divide-x divide-tone-border">
              <a
                aria-label="GitHub source repository"
                className="tone-focus tone-touch-target inline-flex h-full items-center justify-center px-2.5 text-[length:var(--tone-text-xs)] font-medium text-tone-ink transition-colors duration-[var(--tone-dur-micro)] hover:bg-tone-hover first:rounded-s-[var(--tone-radius-pill)]"
                href="https://github.com/realchendahuang/FlareMo"
                rel="noopener noreferrer"
                target="_blank"
                title="GitHub (realchendahuang/FlareMo)"
              >
                <GithubIcon className="size-3.5" />
              </a>

              <LocaleSwitcher
                locale={norm}
                path={currentPath}
                short={true}
                className="inline-flex h-full items-center gap-1 border-none rounded-none bg-transparent px-2.5 text-[length:var(--tone-text-xs)] font-medium text-tone-ink shadow-none hover:bg-tone-hover"
              />

              <ThemeToggle className="inline-flex h-full w-8 items-center justify-center border-none rounded-none last:rounded-e-[var(--tone-radius-pill)]" />
            </div>

            <a
              className="tone-focus hidden 2xl:inline-flex h-8 items-center gap-1.5 rounded-[var(--tone-radius-pill)] border border-tone-border bg-tone-surface px-3 text-[length:var(--tone-text-xs)] font-medium text-tone-ink-secondary shadow-[var(--tone-shadow-xs)] transition-colors duration-[var(--tone-dur-micro)] hover:bg-tone-hover hover:text-tone-ink shrink-0"
              href="https://dash.cloudflare.com/sign-up?utm_source=flaremo"
              rel="noopener noreferrer"
              target="_blank"
              title="Cloudflare"
            >
              <CloudflareIcon className="size-3.5 text-tone-ink-secondary" />
              <span>{labels.cloudflare}</span>
            </a>

            <Button
              render={
                <a href="https://app.flaremo.app" rel="noopener noreferrer" />
              }
              size="xs"
              variant="default"
              className="h-8 rounded-[var(--tone-radius-pill)] px-3.5 shrink-0 font-medium text-[length:var(--tone-text-sm)]"
            >
              {labels.signIn}
            </Button>
          </div>
        </div>
      </header>

      {/* 移动端与平板快捷导航横向滚动条 */}
      <div className="tone-no-scrollbar container-x flex gap-1.5 overflow-x-auto border-b border-tone-border bg-tone-bg py-1.5 lg:hidden">
        {items.map((item, index) => {
          const active = index === activeIndex;
          return (
            <a
              aria-current={active ? "page" : undefined}
              className={cn(
                "tone-nav-item tone-focus shrink-0 rounded-[var(--tone-radius-pill)] px-3 py-1 text-[length:var(--tone-text-sm)] transition-colors duration-[var(--tone-dur-micro)]",
                active
                  ? "bg-tone-surface text-tone-ink shadow-[var(--tone-shadow-border),var(--tone-shadow-xs)] font-medium"
                  : "font-normal text-tone-ink-secondary hover:bg-tone-subtle hover:text-tone-ink",
              )}
              key={item.to}
              href={item.to}
            >
              {item.label}
            </a>
          );
        })}
      </div>
    </>
  );
}

/**
 * Scores every nav item against the current path and returns the index of the
 * most specific match. Exact paths beat prefixes, and the longest prefix wins,
 * so `/docs/deploy` activates Deploy alone instead of Docs and Deploy together.
 */
function resolveActiveNavIndex(
  items: NavItem[],
  currentPath: string,
  currentHash: string,
): number {
  const normCurrent = getPathWithoutLocale(currentPath);
  let bestIndex = -1;
  let bestScore = -1;

  items.forEach((item, index) => {
    const score = navItemScore(normCurrent, currentHash, item.to);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  });

  return bestIndex;
}

function navItemScore(
  currentPath: string,
  currentHash: string,
  itemTo: string,
): number {
  const [itemPath, itemAnchor] = itemTo.split("#");
  const normItemPath = getPathWithoutLocale(itemPath || "/");

  // In-page anchors only win when the hash actually matches.
  if (itemAnchor) {
    return currentPath === normItemPath && currentHash === `#${itemAnchor}`
      ? 1000 + normItemPath.length
      : -1;
  }

  if (normItemPath === "/") {
    return currentPath === "/" && !currentHash ? 0 : -1;
  }

  if (currentPath === normItemPath) {
    return 500 + normItemPath.length;
  }

  if (currentPath.startsWith(`${normItemPath}/`)) {
    return 100 + normItemPath.length;
  }

  return -1;
}
