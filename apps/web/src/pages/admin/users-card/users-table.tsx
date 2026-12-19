import {
  CrownIcon,
  EyeIcon,
  EyeOffIcon,
  KeyRoundIcon,
  MoreHorizontalIcon,
  PlusIcon,
  SearchIcon,
  ShieldCheckIcon,
  Trash2Icon,
  UserCogIcon,
  UserIcon,
  UsersIcon,
  XIcon,
} from "lucide-react";
import type { AdminUser } from "@/api";
import { QueryErrorState } from "@/components/query-error-state";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n";
import { getReaderStatus } from "../use-admin-users";

/**
 * The member list half of the former users-card.tsx AdminPanel: search
 * input, grouped member rows (identity / role badges / reader status /
 * row-action dropdown) and the search empty state. JSX is moved verbatim;
 * state and handlers stay in users-card.tsx and flow in through props.
 */
export function UsersTable({
  allUsers,
  filteredMembers,
  handleRevokeReader,
  handleSetReader,
  handleResetPassword,
  handleUpdateRole,
  isTeamAdmin,
  isTeamOwner,
  memberSearch,
  meQuery,
  setCreateError,
  setCreateOpen,
  setCreatedLink,
  setDeleteTarget,
  setMemberSearch,
  usersQuery,
}: {
  allUsers: AdminUser[];
  filteredMembers: AdminUser[];
  handleRevokeReader: (user: AdminUser) => Promise<void>;
  handleSetReader: (user: AdminUser, days: number) => Promise<void>;
  handleResetPassword: (user: AdminUser) => Promise<void>;
  handleUpdateRole: (user: AdminUser) => Promise<void>;
  isTeamAdmin: boolean;
  isTeamOwner: boolean;
  memberSearch: string;
  meQuery: { data?: { id?: string } };
  setCreateError: (error: string | null) => void;
  setCreateOpen: (open: boolean) => void;
  setCreatedLink: (link: string | null) => void;
  setDeleteTarget: (user: AdminUser | null) => void;
  setMemberSearch: (search: string) => void;
  usersQuery: {
    data?: { users: AdminUser[] };
    isError: boolean;
    isFetching: boolean;
    isLoading: boolean;
    refetch: () => unknown;
  };
}) {
  const { t } = useI18n();
  return (
    <div className="tone-stack flex flex-col gap-5">
      {/* Header: Title with member count & Add button */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-tone-ink">
            {t("admin.usersTitle")}
          </h3>
          <Badge variant="secondary" className="tone-tabular">
            {allUsers.length}
          </Badge>
        </div>
        {isTeamAdmin && (
          <Button
            size="sm"
            type="button"
            onClick={() => {
              setCreateError(null);
              setCreatedLink(null);
              setCreateOpen(true);
            }}
            className="cursor-pointer"
          >
            <PlusIcon data-icon="inline-start" />
            {t("admin.createUser")}
          </Button>
        )}
      </div>
      {/* Lightweight search input: visible if there are more than 3 members or already searching */}
      {(allUsers.length > 3 || memberSearch) && (
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 start-3 size-3.5 -translate-y-1/2 text-tone-ink-faint" />
          <Input
            aria-label={t("admin.memberSearchPlaceholder")}
            className="h-9 border-tone-border bg-tone-subtle ps-9 pe-8 transition-colors hover:border-tone-border-strong focus-visible:bg-tone-input"
            placeholder={t("admin.memberSearchPlaceholder")}
            value={memberSearch}
            onChange={(event) => setMemberSearch(event.target.value)}
          />
          {memberSearch && (
            <Button
              type="button"
              aria-label={t("search.clear")}
              onClick={() => setMemberSearch("")}
              className="absolute top-1/2 end-1.5 -translate-y-1/2 text-tone-ink-muted hover:text-tone-ink [@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-2.5 [@media(pointer:coarse)]:after:content-['']"
              size="icon-xs"
              variant="ghost"
            >
              <XIcon className="size-3.5" />
            </Button>
          )}
        </div>
      )}
      {/* Grouped Member List */}
      <div className="tone-settings-group overflow-hidden rounded-[var(--tone-radius-lg)] border border-tone-border bg-tone-card divide-y divide-tone-border-subtle shadow-[var(--tone-shadow-card)]">
        {usersQuery.isLoading && (
          <div className="flex flex-col gap-2 p-4">
            <Skeleton className="h-12 w-full rounded-[var(--tone-radius-md)]" />
            <Skeleton className="h-12 w-full rounded-[var(--tone-radius-md)]" />
          </div>
        )}

        {usersQuery.isError && (
          <QueryErrorState
            className="min-h-40 py-6 text-tone-ink-muted"
            isRetrying={usersQuery.isFetching}
            onRetry={() => void usersQuery.refetch()}
          />
        )}

        {usersQuery.data &&
          filteredMembers.map((user) => {
            const readerStatus = getReaderStatus(user);
            const isSelf = meQuery.data?.id === user.id;

            return (
              <div
                key={user.id}
                className="flex items-center justify-between gap-3 px-3.5 py-3 transition-colors hover:bg-tone-hover/60"
              >
                {/* Left: Avatar & Identity */}
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar
                    className="size-9 shrink-0"
                    name={user.name || user.username}
                    src={user.avatar_url ?? null}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-medium text-tone-ink">
                        {user.name || user.username}
                      </span>
                      {isSelf && (
                        <Badge variant="outline" className="font-normal">
                          {t("admin.selfBadge")}
                        </Badge>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1 truncate text-[13px] text-tone-ink-muted">
                      <span>@{user.username}</span>
                      <span>·</span>
                      <span className="truncate">{user.email}</span>
                    </div>
                  </div>
                </div>

                {/* Right: Role & Status & Actions */}
                <div className="flex shrink-0 items-center gap-2">
                  {user.role === "owner" ? (
                    <Badge variant="secondary" className="gap-1 font-normal">
                      <CrownIcon className="size-3" />
                      <span>{t("admin.role.owner")}</span>
                    </Badge>
                  ) : user.role === "admin" ? (
                    <Badge variant="secondary" className="gap-1 font-normal">
                      <ShieldCheckIcon className="size-3" />
                      <span>{t("admin.role.admin")}</span>
                    </Badge>
                  ) : user.role === "reader" ? (
                    <div className="flex items-center gap-1.5">
                      <Badge variant="secondary" className="gap-1 font-normal">
                        <EyeIcon className="size-3" />
                        <span>{t("admin.role.reader")}</span>
                      </Badge>
                      {readerStatus &&
                        (readerStatus.expired ? (
                          <Badge variant="destructive">
                            {t("admin.expired")}
                          </Badge>
                        ) : (
                          <span className="tone-tabular hidden text-[13px] text-tone-ink-muted sm:inline">
                            {t("admin.daysLeft", {
                              days: String(readerStatus.days),
                            })}
                          </span>
                        ))}
                    </div>
                  ) : (
                    <Badge variant="outline" className="gap-1 font-normal">
                      <UserIcon className="size-3" />
                      <span>{t("admin.role.member")}</span>
                    </Badge>
                  )}

                  {/* Actions Dropdown */}
                  {user.role !== "owner" &&
                    (() => {
                      const canChangeRole = isTeamOwner;
                      const canManageReader =
                        user.role === "member" ||
                        user.role === "reader" ||
                        user.role === null;
                      const canRevokeReader = user.role === "reader";
                      const canResetPassword =
                        isTeamOwner || user.role === "member";
                      const canDelete = isTeamOwner || user.role !== "admin";
                      const hasNonDeleteActions =
                        canChangeRole ||
                        canManageReader ||
                        canRevokeReader ||
                        canResetPassword;
                      if (!hasNonDeleteActions && !canDelete) return null;
                      return (
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={
                              <Button
                                aria-label={t("admin.memberActions")}
                                size="icon-sm"
                                type="button"
                                variant="ghost"
                                className="size-7 cursor-pointer text-tone-ink-muted hover:text-tone-ink [@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-2 [@media(pointer:coarse)]:after:content-['']"
                              >
                                <MoreHorizontalIcon className="size-4" />
                              </Button>
                            }
                          />
                          <DropdownMenuContent align="end">
                            {canChangeRole && (
                              <DropdownMenuItem
                                onClick={() => void handleUpdateRole(user)}
                              >
                                <UserCogIcon />
                                {user.role === "admin"
                                  ? t("admin.makeMember")
                                  : t("admin.makeAdmin")}
                              </DropdownMenuItem>
                            )}
                            {canManageReader && (
                              <>
                                <DropdownMenuItem
                                  onClick={() => void handleSetReader(user, 30)}
                                >
                                  <EyeIcon />
                                  {user.role === "reader"
                                    ? t("admin.renewReader30")
                                    : t("admin.makeReader30")}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() =>
                                    void handleSetReader(user, 365)
                                  }
                                >
                                  <EyeIcon />
                                  {user.role === "reader"
                                    ? t("admin.renewReader365")
                                    : t("admin.makeReader365")}
                                </DropdownMenuItem>
                              </>
                            )}
                            {canRevokeReader && (
                              <DropdownMenuItem
                                onClick={() => void handleRevokeReader(user)}
                              >
                                <EyeOffIcon />
                                {t("admin.revokeReader")}
                              </DropdownMenuItem>
                            )}
                            {canResetPassword && (
                              <DropdownMenuItem
                                onClick={() => void handleResetPassword(user)}
                              >
                                <KeyRoundIcon />
                                {t("admin.resetPassword")}
                              </DropdownMenuItem>
                            )}
                            {hasNonDeleteActions && canDelete && (
                              <DropdownMenuSeparator />
                            )}
                            {canDelete && (
                              <DropdownMenuItem
                                variant="destructive"
                                onClick={() => setDeleteTarget(user)}
                              >
                                <Trash2Icon />
                                {t("admin.deleteUser")}
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      );
                    })()}
                </div>
              </div>
            );
          })}

        {/* Empty state when searching */}
        {usersQuery.data && filteredMembers.length === 0 && (
          <Empty className="min-h-40 py-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <UsersIcon />
              </EmptyMedia>
              <EmptyTitle>{t("admin.memberSearchEmpty")}</EmptyTitle>
            </EmptyHeader>
            {memberSearch && (
              <EmptyContent>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setMemberSearch("")}
                >
                  {t("admin.clearFilters")}
                </Button>
              </EmptyContent>
            )}
          </Empty>
        )}
      </div>
    </div>
  );
}
