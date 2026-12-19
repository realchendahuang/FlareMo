import {
  type MemosPatScope,
  PERMANENT_MEMOS_PAT_EXPIRES_IN_DAYS,
} from "@flaremo/contracts";
import type { UseQueryResult } from "@tanstack/react-query";
import { KeyRoundIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import type { PersonalAccessToken } from "@/api";
import { QueryErrorState } from "@/components/query-error-state";
import { SecretRevealDialog } from "@/components/secret-reveal-dialog";
import { SettingsSectionGroup } from "@/components/settings-section";
import { Alert } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import type { TranslationKey, TranslationParams } from "@/i18n";
import { formatDateTime } from "@/lib/date-format";
import { useCloseOnSuccess } from "./account-panel-presets";

/** The personal access token group, its create dialog and the one-time reveal,
 *  plus the row that can revoke or delete a single token. */
type AccountTokensSectionProps = {
  copied: boolean;
  createTokenIsPending: boolean;
  createdToken: string | null;
  deletingTokenId: string | undefined;
  locale: string;
  revokingTokenId: string | undefined;
  setTokenExpiryDays: (value: string) => void;
  setTokenName: (value: string) => void;
  setTokenScopes: (value: MemosPatScope[]) => void;
  tokenCopyError: string | null;
  tokenCreateError: string | null;
  tokenError: string | null;
  tokenExpiryDays: string;
  tokenName: string;
  tokenScopes: MemosPatScope[];
  tokensQuery: UseQueryResult<
    { personal_access_tokens: PersonalAccessToken[] },
    Error
  >;
  onCopyToken: () => Promise<void>;
  onCreateToken: () => Promise<void>;
  onRevokeToken: (id: string) => Promise<void>;
  onDeleteToken: (id: string) => Promise<void>;
  onHideCreatedToken: () => void;

  t: (key: TranslationKey, params?: TranslationParams) => string;
};

export function AccountTokensSection({
  copied,
  createTokenIsPending,
  createdToken,
  deletingTokenId,
  locale,
  revokingTokenId,
  setTokenExpiryDays,
  setTokenName,
  setTokenScopes,
  tokenCopyError,
  tokenCreateError,
  tokenError,
  tokenExpiryDays,
  tokenName,
  tokenScopes,
  tokensQuery,
  onCopyToken,
  onCreateToken,
  onRevokeToken,
  onDeleteToken,
  onHideCreatedToken,

  t,
}: AccountTokensSectionProps) {
  const [createTokenOpen, setCreateTokenOpen] = useState(false);
  const adminScoped = tokenScopes.includes("admin");
  const permanent =
    tokenExpiryDays === String(PERMANENT_MEMOS_PAT_EXPIRES_IN_DAYS);

  // Auto-close dialogs on mutation success
  useCloseOnSuccess(createTokenIsPending, tokenCreateError !== null, () =>
    setCreateTokenOpen(false),
  );

  return (
    <>
      <SettingsSectionGroup
        title={
          <div className="flex items-center justify-between">
            <span>{t("auth.tokensTitle")}</span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setCreateTokenOpen(true)}
            >
              <PlusIcon data-icon="inline-start" className="size-3.5" />
              {t("auth.createToken")}
            </Button>
          </div>
        }
      >
        {tokenError && (
          <div className="p-3">
            <Alert variant="destructive">{tokenError}</Alert>
          </div>
        )}

        {tokensQuery.isLoading && <TokenListSkeleton />}
        {tokensQuery.isError && (
          <QueryErrorState
            className="min-h-40 py-6 text-tone-ink-muted"
            isRetrying={tokensQuery.isFetching}
            onRetry={() => void tokensQuery.refetch()}
          />
        )}
        {tokensQuery.data?.personal_access_tokens.length === 0 && (
          <Empty className="min-h-36 py-6">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <KeyRoundIcon />
              </EmptyMedia>
              <EmptyTitle>{t("auth.noTokens")}</EmptyTitle>
            </EmptyHeader>
          </Empty>
        )}
        {tokensQuery.data?.personal_access_tokens.map((token) => (
          <PersonalAccessTokenRow
            key={token.id}
            deleting={deletingTokenId === token.id}
            locale={locale}
            pending={revokingTokenId === token.id}
            token={token}
            onRevoke={() => onRevokeToken(token.id)}
            onDelete={() => onDeleteToken(token.id)}
            t={t}
          />
        ))}
      </SettingsSectionGroup>

      {/* Create Token Dialog */}
      <Dialog open={createTokenOpen} onOpenChange={setCreateTokenOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("auth.createToken")}</DialogTitle>
          </DialogHeader>
          <form
            className="tone-stack flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void onCreateToken();
            }}
          >
            <label
              className="tone-field flex flex-col gap-1.5 text-sm font-medium text-tone-ink-secondary"
              htmlFor="token-name"
            >
              {t("auth.tokenName")}
              <Input
                autoComplete="off"
                disabled={createTokenIsPending}
                id="token-name"
                maxLength={64}
                required
                value={tokenName}
                onChange={(event) => setTokenName(event.target.value)}
              />
            </label>
            <label
              className="tone-field flex flex-col gap-1.5 text-sm font-medium text-tone-ink-secondary"
              htmlFor="token-scopes"
            >
              {t("auth.tokenScopes")}
              <Select
                disabled={createTokenIsPending}
                id="token-scopes"
                value={tokenScopes.includes("admin") ? "admin" : "notes"}
                onChange={(event) => {
                  const next = event.target.value as MemosPatScope;
                  setTokenScopes([next]);
                  // A permanent token may only carry the notes scope. Clear
                  // the opt-in when the user switches to admin.
                  if (next === "admin" && permanent) setTokenExpiryDays("");
                }}
              >
                <option value="notes">{t("auth.tokenScopeNotes")}</option>
                <option value="admin">{t("auth.tokenScopeAdmin")}</option>
              </Select>
              <span className="text-[13px] font-normal text-tone-ink-muted">
                {adminScoped
                  ? t("auth.tokenScopeAdminHint")
                  : t("auth.tokenScopeNotesHint")}
              </span>
            </label>
            {!permanent && (
              <label
                className="tone-field flex flex-col gap-1.5 text-sm font-medium text-tone-ink-secondary"
                htmlFor="token-expiry"
              >
                {t("auth.tokenExpiry")}
                <Input
                  autoComplete="off"
                  disabled={createTokenIsPending}
                  id="token-expiry"
                  max={365}
                  min={1}
                  placeholder="365"
                  type="number"
                  value={tokenExpiryDays}
                  onChange={(event) => setTokenExpiryDays(event.target.value)}
                />
                <span className="text-[13px] font-normal text-tone-ink-muted">
                  {t("auth.tokenExpiryHint")}
                </span>
              </label>
            )}
            {!adminScoped && (
              <label
                className="flex items-center justify-between gap-3 text-sm font-medium text-tone-ink"
                htmlFor="token-permanent"
              >
                <span>{t("auth.tokenPermanent")}</span>
                <Switch
                  aria-label={t("auth.tokenPermanent")}
                  checked={permanent}
                  disabled={createTokenIsPending}
                  id="token-permanent"
                  onCheckedChange={(checked) =>
                    setTokenExpiryDays(
                      checked
                        ? String(PERMANENT_MEMOS_PAT_EXPIRES_IN_DAYS)
                        : "",
                    )
                  }
                />
              </label>
            )}
            {tokenCreateError && (
              <Alert variant="destructive">{tokenCreateError}</Alert>
            )}
            <DialogFooter className="mt-2">
              <Button
                disabled={createTokenIsPending}
                type="button"
                variant="outline"
                onClick={() => setCreateTokenOpen(false)}
              >
                {t("common.cancel")}
              </Button>
              <Button loading={createTokenIsPending} type="submit">
                {t("auth.createToken")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Secret Reveal Dialog (PAT once-only reveal) */}
      <SecretRevealDialog
        closeLabelKey="auth.hideToken"
        copied={copied}
        copyError={tokenCopyError}
        copyLabelKey="auth.copyToken"
        description={t("auth.tokenShownOnceDescription")}
        onCopy={() => void onCopyToken()}
        onOpenChange={(open) => {
          if (!open) onHideCreatedToken();
        }}
        open={createdToken !== null}
        t={t}
        titleKey="auth.tokenShownOnce"
        value={createdToken ?? ""}
      />
    </>
  );
}

function PersonalAccessTokenRow({
  deleting,
  locale,
  pending,
  t,
  token,
  onRevoke,
  onDelete,
}: {
  deleting: boolean;
  locale: string;
  pending: boolean;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  token: PersonalAccessToken;
  onRevoke: () => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [confirmingRevoke, setConfirmingRevoke] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const expiry = token.expires_at
    ? formatDateTime(token.expires_at, locale)
    : t("auth.never");

  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-3 transition-colors hover:bg-tone-hover/60">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-medium text-tone-ink">
            {token.name ?? t("auth.unnamedToken")}
          </p>
          <Badge variant={token.enabled ? "secondary" : "outline"}>
            {token.enabled ? t("auth.active") : t("auth.revoked")}
          </Badge>
        </div>
        <div className="tone-tabular mt-0.5 truncate text-[13px] text-tone-ink-muted">
          <span className="font-mono">
            {token.prefix ?? "memos_pat_"}
            {token.start ? `${token.start}…` : ""}
          </span>
          {" · "}
          {t("auth.expires")}: {expiry}
          {" · "}
          {token.scopes.includes("admin")
            ? t("auth.tokenScopeAdmin")
            : t("auth.tokenScopeNotes")}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {token.enabled && (
          <Button
            disabled={deleting}
            loading={pending}
            size="sm"
            variant="ghost"
            onClick={() => setConfirmingRevoke(true)}
          >
            {t("auth.revokeToken")}
          </Button>
        )}
        <Button
          disabled={pending}
          loading={deleting}
          size="sm"
          variant="ghost"
          className="text-tone-ink-muted hover:text-[var(--tone-danger-ink)]"
          onClick={() => setConfirmingDelete(true)}
        >
          {t("auth.deleteToken")}
        </Button>
      </div>

      <AlertDialog open={confirmingRevoke} onOpenChange={setConfirmingRevoke}>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("auth.revokeToken")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("auth.revokeTokenConfirm", {
                name: token.name ?? t("auth.unnamedToken"),
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={(event) => {
                event.preventDefault();
                setConfirmingRevoke(false);
                void onRevoke();
              }}
            >
              {t("auth.revokeToken")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmingDelete} onOpenChange={setConfirmingDelete}>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("auth.deleteToken")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("auth.deleteTokenConfirm", {
                name: token.name ?? t("auth.unnamedToken"),
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={(event) => {
                event.preventDefault();
                setConfirmingDelete(false);
                void onDelete();
              }}
            >
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function TokenListSkeleton() {
  return (
    <div className="flex flex-col divide-y divide-tone-border-subtle">
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-14 w-full" />
    </div>
  );
}
