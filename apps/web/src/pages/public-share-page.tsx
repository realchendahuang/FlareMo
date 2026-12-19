import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Link2OffIcon } from "lucide-react";
import { getPublicShare } from "@/api";
import { FlareMoLogo } from "@/components/flaremo-logo";
import { MemoReadingView } from "@/components/reading/memo-reading-view";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n";
import { injectShareTokenIntoFileUrls } from "@/lib/attachment-refs";
import { formatMemoTime } from "@/lib/memo";
import { queryKeys } from "@/lib/query-keys";

const HOME_SEARCH = {
  compose: undefined,
  q: undefined,
  space: undefined,
  tag: undefined,
  untagged: undefined,
  view: undefined,
} as const;

export function PublicSharePage({ token }: { token: string }) {
  const { locale, t } = useI18n();
  const shareQuery = useQuery({
    queryKey: queryKeys.publicShare(token),
    queryFn: () => getPublicShare(token),
    retry: false,
  });

  return (
    <div className="min-h-svh bg-tone-bg px-4 py-6 text-tone-ink sm:py-10">
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <header className="border-b border-tone-border pb-4">
          <Link
            className="tone-focus inline-flex w-fit rounded-[var(--tone-radius-sm)]"
            search={HOME_SEARCH}
            to="/"
          >
            <FlareMoLogo labelClassName="text-lg" markClassName="size-7" />
          </Link>
        </header>
        {shareQuery.isLoading && (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-8 w-32" />
            <Skeleton className="h-48 w-full" />
          </div>
        )}
        {shareQuery.isError && (
          <Empty className="min-h-72 border border-tone-border bg-tone-card">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Link2OffIcon />
              </EmptyMedia>
              <EmptyTitle>{t("share.unavailable")}</EmptyTitle>
              <EmptyDescription>
                {t("share.unavailableDescription")}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent className="flex-row flex-wrap justify-center">
              <Button
                loading={shareQuery.isFetching}
                size="sm"
                variant="outline"
                onClick={() => void shareQuery.refetch()}
              >
                {t("common.retry")}
              </Button>
              <Button
                render={<Link search={HOME_SEARCH} to="/" />}
                size="sm"
                variant="ghost"
              >
                {t("notFound.home")}
              </Button>
            </EmptyContent>
          </Empty>
        )}
        {shareQuery.data && (
          // overflow-clip keeps the rounded clipping but, unlike the Card
          // base's overflow-hidden, does not turn the card into a scroll
          // container — the sticky reading transport needs the viewport as
          // its scrollport.
          <Card className="overflow-clip">
            <CardHeader>
              <CardTitle className="tone-tabular text-sm font-normal text-tone-ink-muted">
                {formatMemoTime(shareQuery.data.memo.display_time, locale)}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              <MemoReadingView
                attachments={shareQuery.data.attachments}
                content={injectShareTokenIntoFileUrls(
                  shareQuery.data.memo.content,
                  token,
                )}
                contentClassName="text-base"
              />
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}
