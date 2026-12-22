import {
  FileUpIcon,
  PackageIcon,
  RefreshCwIcon,
  StoreIcon,
} from "lucide-react";
import { useRef } from "react";
import type { PluginStoreEntry } from "@/api";
import { QueryErrorState } from "@/components/query-error-state";
import { SettingsSectionGroup } from "@/components/settings-section";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useI18n } from "@/i18n";
import { localized } from "./plugin-row";
import type { PluginSettingsState } from "./use-plugin-settings";

/**
 * The store card: every configured directory, its entries and the
 * install/update button, plus the local-package upload.
 */
export function PluginStoreCard({
  busy,
  locale,
  installMutation,
  uploadMutation,
  uploadError,
  storeQuery,
  storeEntries,
  storeSourceName,
}: {
  busy: boolean;
  locale: string;
  installMutation: PluginSettingsState["installMutation"];
  uploadMutation: PluginSettingsState["uploadMutation"];
  uploadError: string | null;
  storeQuery: PluginSettingsState["storeQuery"];
  storeEntries: PluginSettingsState["storeEntries"];
  storeSourceName: PluginSettingsState["storeSourceName"];
}) {
  const { t } = useI18n();
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const handleUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) uploadMutation.mutate(file);
  };

  const installButtonFor = (entry: PluginStoreEntry) => {
    const updating = entry.installedVersion !== null;
    return (
      <Button
        className="w-full"
        disabled={busy}
        loading={
          installMutation.isPending &&
          installMutation.variables?.id === entry.id
        }
        size="sm"
        type="button"
        variant="outline"
        onClick={() =>
          installMutation.mutate({ id: entry.id, sourceId: entry.sourceId })
        }
      >
        <PackageIcon data-icon="inline-start" />
        {updating
          ? t("admin.plugins.updateTo", { version: entry.version })
          : t("admin.plugins.install")}
      </Button>
    );
  };

  return (
    <SettingsSectionGroup
      footer={t("admin.plugins.storeDescription")}
      title={
        <div className="flex items-center justify-between gap-3">
          <span>{t("admin.plugins.store")}</span>
          <div className="flex items-center gap-1">
            <input
              accept=".zip,application/zip"
              className="hidden"
              ref={uploadInputRef}
              type="file"
              onChange={handleUpload}
            />
            <Button
              disabled={busy}
              loading={uploadMutation.isPending}
              size="sm"
              type="button"
              variant="outline"
              onClick={() => uploadInputRef.current?.click()}
            >
              <FileUpIcon data-icon="inline-start" />
              {t("admin.plugins.upload")}
            </Button>
            <Button
              aria-label={t("admin.plugins.refresh")}
              disabled={storeQuery.isFetching}
              size="icon-sm"
              type="button"
              variant="ghost"
              onClick={() => void storeQuery.refetch()}
            >
              <RefreshCwIcon
                className={
                  storeQuery.isFetching ? "motion-safe:animate-spin" : undefined
                }
              />
            </Button>
          </div>
        </div>
      }
    >
      {uploadError && (
        <div className="p-3.5">
          <Alert variant="destructive">{uploadError}</Alert>
        </div>
      )}
      {(storeQuery.data?.sources ?? []).length > 0 && (
        <div className="flex flex-wrap items-center gap-2 px-3.5 py-2.5">
          <StoreIcon className="size-4 shrink-0 text-tone-ink-muted" />
          {(storeQuery.data?.sources ?? []).map((source) => (
            <Badge
              className="max-w-full truncate"
              key={source.id}
              title={
                source.error ? `${source.name}: ${source.error}` : source.url
              }
              variant={source.error ? "destructive" : "secondary"}
            >
              <span className="truncate">
                {source.name}
                {source.error ? ` · ${source.error}` : ""}
              </span>
            </Badge>
          ))}
        </div>
      )}
      {storeQuery.isPending && (
        <div className="flex items-center gap-2 px-3.5 py-4 text-sm text-tone-ink-muted">
          <Spinner className="size-4" />
          {t("admin.plugins.loading")}
        </div>
      )}
      {storeQuery.isError && (
        <QueryErrorState
          className="min-h-36 py-6 text-tone-ink-muted"
          isRetrying={storeQuery.isFetching}
          onRetry={() => void storeQuery.refetch()}
        />
      )}
      {storeEntries.map((entry) => (
        <div
          className="flex items-center justify-between gap-3 px-3.5 py-3 transition-colors hover:bg-tone-hover/60"
          key={`${entry.sourceId}:${entry.id}`}
        >
          <div className="flex min-w-0 items-center gap-3">
            {entry.preview ? (
              <img
                alt=""
                className="size-10 shrink-0 rounded-[var(--tone-radius-sm)] object-cover ring-1 ring-inset ring-tone-border-subtle"
                decoding="async"
                loading="lazy"
                src={entry.preview}
              />
            ) : (
              <div className="flex size-10 shrink-0 items-center justify-center rounded-[var(--tone-radius-sm)] bg-tone-subtle">
                <PackageIcon className="size-4 text-tone-ink-muted" />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="truncate text-sm font-medium text-tone-ink">
                  {localized(entry.name, locale, entry.id)}
                </p>
                <Badge variant="secondary">
                  {t(
                    entry.tier === "official"
                      ? "admin.plugins.tierOfficial"
                      : "admin.plugins.tierCommunity",
                  )}
                </Badge>
                {entry.installedVersion && (
                  <Badge variant="outline">
                    {t("admin.plugins.installedBadge", {
                      version: entry.installedVersion,
                    })}
                  </Badge>
                )}
              </div>
              <div className="mt-0.5 truncate text-[13px] text-tone-ink-muted">
                {localized(entry.description, locale, "") ||
                  entry.author?.name ||
                  storeSourceName(entry.sourceId)}
              </div>
              {(entry.contributes?.shareCardTemplates ?? []).some(
                (card) => card.preview,
              ) && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(entry.contributes?.shareCardTemplates ?? [])
                    .filter((card) => card.preview)
                    .slice(0, 5)
                    .map((card) => (
                      <img
                        alt={localized(card.name, locale, card.id)}
                        className="h-14 w-auto rounded-[var(--tone-radius-sm)] object-cover ring-1 ring-tone-border-subtle"
                        decoding="async"
                        key={card.id}
                        loading="lazy"
                        src={card.preview ?? ""}
                        title={localized(card.name, locale, card.id)}
                      />
                    ))}
                </div>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {installButtonFor(entry)}
          </div>
        </div>
      ))}
      {storeQuery.data && storeEntries.length === 0 && (
        <p className="px-3.5 py-4 text-sm text-tone-ink-muted">
          {t("admin.plugins.storeEmpty")}
        </p>
      )}
    </SettingsSectionGroup>
  );
}
