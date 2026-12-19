import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { FlareMoLogo } from "@/components/flaremo-logo";
import { LocaleSwitcher } from "@/components/locale-switcher";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useI18n } from "@/i18n";
import { TIMELINE_SEARCH } from "@/lib/timeline-search";

export function AuthPageFrame({
  children,
  description,
  eyebrow,
  title,
}: {
  children: ReactNode;
  description?: string;
  eyebrow?: string;
  title: string;
}) {
  const { t } = useI18n();

  return (
    <main className="grid min-h-svh lg:grid-cols-2" data-auth-page>
      <aside className="relative hidden overflow-hidden bg-tone-subtle lg:flex lg:flex-col lg:justify-between lg:border-e lg:border-tone-border lg:p-12">
        <div className="flex items-center gap-2.5">
          <Link
            className="tone-focus rounded-[var(--tone-radius-sm)]"
            search={{ ...TIMELINE_SEARCH }}
            to="/"
          >
            <FlareMoLogo labelClassName="text-lg" markClassName="size-8" />
          </Link>
        </div>
        <div className="relative max-w-md">
          <span
            aria-hidden="true"
            className="mb-6 block h-1 w-10 rounded-[var(--tone-radius-pill)] bg-brand-gradient"
          />
          <h1 className="max-w-sm font-heading text-4xl font-semibold leading-[1.1] tracking-tight text-balance text-tone-ink xl:text-5xl">
            {t("auth.brandTitle")}
          </h1>
        </div>
      </aside>
      <div className="relative flex min-h-svh flex-col bg-tone-bg">
        <header className="flex shrink-0 items-center justify-between p-4 lg:absolute lg:inset-x-0 lg:top-0 lg:justify-end">
          <Link
            className="tone-focus rounded-[var(--tone-radius-sm)] lg:hidden"
            search={{ ...TIMELINE_SEARCH }}
            to="/"
          >
            <FlareMoLogo labelClassName="text-lg" markClassName="size-7" />
          </Link>
          <LocaleSwitcher />
        </header>
        <div className="flex flex-1 items-start justify-center px-4 pb-8 pt-6 lg:pt-[14vh]">
          <Card className="w-full max-w-[400px] gap-5 py-6 shadow-[var(--tone-shadow-card)] [--card-spacing:--spacing(6)]">
            <CardHeader className="gap-2">
              {eyebrow ? (
                <span className="text-[13px] font-medium text-tone-accent-ink">
                  {eyebrow}
                </span>
              ) : null}
              <CardTitle className="text-xl font-semibold tracking-tight">
                {title}
              </CardTitle>
              {description ? (
                <CardDescription className="text-sm leading-6 text-pretty">
                  {description}
                </CardDescription>
              ) : null}
            </CardHeader>
            <CardContent>{children}</CardContent>
          </Card>
        </div>
      </div>
    </main>
  );
}
