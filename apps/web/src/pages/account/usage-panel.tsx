import type { UseQueryResult } from "@tanstack/react-query";
import { InfoIcon } from "lucide-react";
import type { CloudflareUsageReport, VectorUsageReport } from "@/api";
import { QueryErrorState } from "@/components/query-error-state";
import {
  SettingsRow,
  SettingsSectionGroup,
} from "@/components/settings-section";
import { Skeleton } from "@/components/ui/skeleton";
import type { TranslationKey } from "@/i18n";
import { formatBytes } from "@/lib/utils";

type UsagePanelProps = {
  t: (key: TranslationKey) => string;
  vectorUsageQuery: UseQueryResult<VectorUsageReport>;
  cfUsageQuery: UseQueryResult<CloudflareUsageReport>;
};

export function UsagePanel({
  t,
  vectorUsageQuery,
  cfUsageQuery,
}: UsagePanelProps) {
  return (
    <div className="tone-stack flex flex-col gap-5">
      <SettingsSectionGroup
        title={t("usage.vectorTitle")}
        footer={
          <span className="flex items-start gap-1.5 pt-1 text-[13px] text-tone-ink-muted">
            <InfoIcon aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            <span>{t("usage.disclaimer")}</span>
          </span>
        }
      >
        {vectorUsageQuery.isLoading ? (
          <div className="p-4">
            <Skeleton className="h-24 w-full" />
          </div>
        ) : vectorUsageQuery.isError || !vectorUsageQuery.data ? (
          <QueryErrorState
            className="min-h-36 py-6 text-tone-ink-muted"
            isRetrying={vectorUsageQuery.isFetching}
            onRetry={() => void vectorUsageQuery.refetch()}
          />
        ) : (
          <VectorUsageContent report={vectorUsageQuery.data} t={t} />
        )}
      </SettingsSectionGroup>
      {cfUsageQuery.isError ? (
        <SettingsSectionGroup title={t("usage.cfTitle")}>
          <QueryErrorState
            className="min-h-36 py-6 text-tone-ink-muted"
            isRetrying={cfUsageQuery.isFetching}
            onRetry={() => void cfUsageQuery.refetch()}
          />
        </SettingsSectionGroup>
      ) : cfUsageQuery.data?.available &&
        (cfUsageQuery.data.workers ||
          cfUsageQuery.data.d1 ||
          cfUsageQuery.data.r2) ? (
        <SettingsSectionGroup
          title={t("usage.cfTitle")}
          footer={
            <span className="flex items-start gap-1.5 pt-1 text-[13px] text-tone-ink-muted">
              <InfoIcon
                aria-hidden="true"
                className="mt-0.5 size-3.5 shrink-0"
              />
              <span>{t("usage.cfDisclaimer")}</span>
            </span>
          }
        >
          <CloudflareUsageContent report={cfUsageQuery.data} t={t} />
        </SettingsSectionGroup>
      ) : null}
    </div>
  );
}

function VectorUsageContent({
  report,
  t,
}: {
  report: VectorUsageReport;
  t: (key: TranslationKey) => string;
}) {
  const totalStored = report.indexes.reduce(
    (sum, index) => sum + index.stored_dimensions,
    0,
  );
  const totalVectors = report.indexes.reduce(
    (sum, index) => sum + index.vectors_count,
    0,
  );

  return (
    <div className="flex flex-col divide-y divide-tone-border-subtle">
      <SettingsRow label={t("usage.model")} value={report.model} />
      <SettingsRow
        label={t("usage.vectors")}
        value={
          <span className="tone-tabular">
            {`${totalVectors.toLocaleString()} (${report.dimensions})`}
          </span>
        }
      />
      <div className="flex flex-col gap-4 px-3.5 py-4">
        <UsageBar
          hint={t("usage.storedHint")}
          label={t("usage.stored")}
          used={totalStored}
          limit={report.stored_limit}
        />
        <UsageBar
          label={t("usage.queried")}
          used={report.queried_dimensions_this_month}
          limit={report.queried_limit}
        />
        {report.plan && <PlanQuotaBars plan={report.plan} t={t} />}
      </div>
    </div>
  );
}

const formatLocaleNumber = (value: number) => value.toLocaleString();

function CloudflareUsageContent({
  report,
  t,
}: {
  report: CloudflareUsageReport;
  t: (key: TranslationKey) => string;
}) {
  return (
    <div className="flex flex-col divide-y divide-tone-border-subtle">
      <SettingsRow
        label={t("usage.cfPeriod")}
        value={
          <span className="tone-tabular">
            {`${report.window.since.slice(0, 10)} ~ ${report.window.until.slice(0, 10)} (UTC)`}
          </span>
        }
      />
      {report.workers && (
        <SettingsRow
          label={t("usage.cfWorkerRequests")}
          value={
            <span className="tone-tabular">
              {report.workers.requests.toLocaleString()}
            </span>
          }
        />
      )}
      {report.d1 && (
        <>
          <SettingsRow
            label={t("usage.cfD1Storage")}
            value={
              <span className="tone-tabular">
                {report.d1.storageBytes !== null
                  ? formatBytes(report.d1.storageBytes)
                  : "—"}
              </span>
            }
          />
          <SettingsRow
            label={t("usage.cfD1Rows")}
            value={
              <span className="tone-tabular">
                {`${report.d1.rowsRead.toLocaleString()} / ${report.d1.rowsWritten.toLocaleString()}`}
              </span>
            }
          />
        </>
      )}
      {report.r2 && (
        <>
          <SettingsRow
            label={t("usage.cfR2Storage")}
            value={
              <span className="tone-tabular">
                {report.r2.storageBytes !== null
                  ? formatBytes(report.r2.storageBytes)
                  : "—"}
              </span>
            }
          />
          <SettingsRow
            label={t("usage.cfR2Objects")}
            value={
              <span className="tone-tabular">
                {report.r2.objectCount !== null
                  ? report.r2.objectCount.toLocaleString()
                  : "—"}
              </span>
            }
          />
          <SettingsRow
            label={t("usage.cfR2Ops")}
            value={
              <span className="tone-tabular">
                {`${formatLocaleNumber(report.r2.classAOps)} / ${formatLocaleNumber(report.r2.classBOps)}`}
              </span>
            }
          />
        </>
      )}
      {report.errors.length > 0 && (
        <div className="p-4 text-[13px] text-tone-ink-muted">
          {t("usage.cfPartial")} ({report.errors.join("; ")})
        </div>
      )}
    </div>
  );
}

type QuotaRow = {
  key: TranslationKey;
  used: number;
  limit: number | null;
  format: (value: number) => string;
};

const localeFormat = (value: number) => value.toLocaleString();

function PlanQuotaBars({
  plan,
  t,
}: {
  plan: NonNullable<VectorUsageReport["plan"]>;
  t: (key: TranslationKey) => string;
}) {
  const userRows: QuotaRow[] | null = plan.user
    ? [
        {
          key: "usage.planStorage",
          used: plan.user.usage.attachmentStorageBytes,
          limit: plan.user.limits.attachmentStorageBytes,
          format: formatBytes,
        },
        {
          key: "usage.planEmbeddingTokens",
          used: plan.user.usage.aiEmbeddingTokensPerMonth,
          limit: plan.user.limits.aiEmbeddingTokensPerMonth,
          format: localeFormat,
        },
        {
          key: "usage.planSearchQueries",
          used: plan.user.usage.semanticSearchQueriesPerMonth,
          limit: plan.user.limits.semanticSearchQueriesPerMonth,
          format: localeFormat,
        },
        {
          key: "usage.planMemos",
          used: plan.user.usage.maxMemosPerUser,
          limit: plan.user.limits.maxMemosPerUser,
          format: localeFormat,
        },
      ]
    : null;
  const userLimited = userRows?.filter((row) => row.limit !== null) ?? [];

  const deploymentRows: QuotaRow[] = [
    {
      key: "usage.planStorage",
      used: plan.usage.attachmentStorageBytes,
      limit: plan.limits.attachmentStorageBytes,
      format: formatBytes,
    },
    {
      key: "usage.planEmbeddingTokens",
      used: plan.usage.aiEmbeddingTokensPerMonth,
      limit: plan.limits.aiEmbeddingTokensPerMonth,
      format: localeFormat,
    },
    {
      key: "usage.planSearchQueries",
      used: plan.usage.semanticSearchQueriesPerMonth,
      limit: plan.limits.semanticSearchQueriesPerMonth,
      format: localeFormat,
    },
    {
      key: "usage.planMembers",
      used: plan.usage.maxMembersPerDeployment,
      limit: plan.limits.maxMembersPerDeployment,
      format: localeFormat,
    },
  ];
  const deploymentLimited = deploymentRows.filter((row) => row.limit !== null);

  if (userLimited.length === 0 && deploymentLimited.length === 0) return null;
  return (
    <div className="flex flex-col gap-3 border-t border-tone-border-subtle pt-4">
      {userLimited.length > 0 && (
        <>
          <p className="text-sm font-medium text-tone-ink">
            {t("usage.planUserTitle")}
          </p>
          {userLimited.map((row) => (
            <UsageBar
              key={`user-${row.key}`}
              label={t(row.key)}
              used={row.used}
              limit={row.limit as number}
              formatValue={row.format}
            />
          ))}
        </>
      )}
      {deploymentLimited.length > 0 && (
        <>
          <p className="text-sm font-medium text-tone-ink">
            {t("usage.planTitle")}
          </p>
          {deploymentLimited.map((row) => (
            <UsageBar
              key={`deployment-${row.key}`}
              label={t(row.key)}
              used={row.used}
              limit={row.limit as number}
              formatValue={row.format}
            />
          ))}
        </>
      )}
    </div>
  );
}

function UsageBar({
  label,
  hint,
  used,
  limit,
  formatValue,
}: {
  label: string;
  hint?: string;
  used: number;
  limit: number;
  formatValue?: (value: number) => string;
}) {
  const format = formatValue ?? ((value: number) => value.toLocaleString());
  const percent = limit > 0 ? Math.min(100, (used / limit) * 100) : 0;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-sm">
        <span className="flex items-baseline gap-2">
          <span className="text-tone-ink">{label}</span>
          {hint ? (
            <span className="text-[13px] text-tone-ink-muted">{hint}</span>
          ) : null}
        </span>
        <span className="tone-tabular ms-auto text-tone-ink-muted">
          {format(used)} / {format(limit)}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-tone-subtle">
        {percent > 0 ? (
          <div
            className="h-full w-full origin-start rounded-full bg-tone-accent motion-safe:transition-transform"
            style={{ transform: `scaleX(${percent / 100})` }}
          />
        ) : null}
      </div>
    </div>
  );
}
