/**
 * The settings dialog shell: the modal's frame (mobile master/detail and the
 * desktop split view) and the two exported entry points. Section state and
 * query orchestration live in `account/use-account-page-state`, the nav
 * table in `account/settings-nav`, the section bodies in
 * `account/settings-section-content`, and the server writes in
 * `account/use-account-settings-mutations`.
 */

import { useNavigate, useSearch } from "@tanstack/react-router";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  LogOutIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  SettingsRow,
  SettingsSectionGroup,
} from "@/components/settings-section";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { TIMELINE_SEARCH } from "@/lib/timeline-search";
import { cn } from "@/lib/utils";
import {
  roleLabel,
  SettingsSectionContent,
} from "./account/settings-section-content";
import { useAccountPageState } from "./account/use-account-page-state";

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window === "undefined"
      ? true
      : window.matchMedia("(min-width: 640px)").matches,
  );
  useEffect(() => {
    const query = window.matchMedia("(min-width: 640px)");
    const handleChange = (event: MediaQueryListEvent) =>
      setIsDesktop(event.matches);
    setIsDesktop(query.matches);
    query.addEventListener("change", handleChange);
    return () => query.removeEventListener("change", handleChange);
  }, []);
  return isDesktop;
}

export function AccountSettingsDialog({
  open,
  onClose,
  initialSection,
}: {
  open: boolean;
  onClose: () => void;
  initialSection?: string;
}) {
  const {
    accountPanel,
    activeLabel,
    cfUsageQuery,
    dataTasksQuery,
    handleSignOut,
    isInstanceOwner,
    isTeamAdmin,
    meQuery,
    mobileView,
    navGroups,
    retryExportMutation,
    section,
    session,
    setMobileView,
    setSection,
    showVoiceSettings,
    t,
    vectorUsageQuery,
  } = useAccountPageState({ open, initialSection });
  const popupRef = useRef<HTMLDivElement>(null);
  const isDesktop = useIsDesktop();

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent
        // Pointer opens land on the panel itself, not the first row: focusing
        // the profile card painted a focus ring on every open. Keyboard
        // opens keep the default so tab order still starts inside.
        initialFocus={(type) => (type === "keyboard" ? true : popupRef.current)}
        ref={popupRef}
        showCloseButton={false}
        className="flex h-svh max-h-svh w-full max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 bg-tone-bg p-0 sm:h-[min(46rem,calc(100svh-4rem))] sm:max-h-[calc(100svh-4rem)] sm:max-w-4xl sm:flex-row sm:rounded-[var(--tone-radius-xl)] sm:border sm:border-tone-border"
      >
        {!isDesktop && (
          <>
            {/* ========================================================================= */}
            {/* 1. NARROW SCREEN / MOBILE: MASTER VIEW (一级主菜单)                         */}
            {/* ========================================================================= */}
            <div
              className={cn(
                "flex flex-1 flex-col overflow-hidden bg-tone-bg sm:hidden",
                mobileView === "detail" && "hidden",
              )}
            >
              {/* Mobile Master Navigation Bar */}
              <div className="flex shrink-0 items-center justify-between border-b border-tone-border bg-tone-bg px-4 py-3">
                <DialogTitle className="text-lg font-semibold tracking-tight text-tone-ink">
                  {t("settings.title")}
                </DialogTitle>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onClose}
                  className="h-8 px-2.5 font-medium text-tone-accent-ink hover:bg-tone-hover hover:text-tone-accent-ink [@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-2 [@media(pointer:coarse)]:after:content-['']"
                >
                  {t("settings.done")}
                </Button>
              </div>

              {/* Mobile Master List */}
              <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-4">
                {/* Apple ID Style Account Header */}
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setSection("account");
                    setMobileView("detail");
                  }}
                  className="tone-card tone-press-card h-auto w-full justify-between gap-3.5 rounded-[var(--tone-radius-xl)] border border-tone-border bg-tone-card p-4 text-start font-normal whitespace-normal shadow-[var(--tone-shadow-card)] hover:bg-tone-hover active:bg-tone-selected"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <Avatar
                      src={
                        meQuery.data?.avatar_url ??
                        session.data?.user.image ??
                        null
                      }
                      name={
                        meQuery.data?.name ??
                        session.data?.user.name ??
                        session.data?.user.username ??
                        ""
                      }
                      size="xl"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-base font-semibold text-tone-ink">
                        {meQuery.data?.name ??
                          session.data?.user.name ??
                          session.data?.user.username}
                      </div>
                      <div className="mt-0.5 truncate text-[13px] text-tone-ink-muted">
                        {session.data?.user.username
                          ? `@${session.data.user.username}`
                          : session.data?.user.email}
                      </div>
                      {meQuery.data?.role && (
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <Badge variant="secondary" className="font-normal">
                            {roleLabel(meQuery.data?.role, t)}
                          </Badge>
                        </div>
                      )}
                    </div>
                  </div>
                  <ChevronRightIcon className="size-5 shrink-0 text-tone-ink-faint rtl:rotate-180" />
                </Button>

                {/* Mobile Nav Groups */}
                {navGroups.map((group) => (
                  <SettingsSectionGroup
                    key={group.titleKey ?? "default"}
                    title={group.titleKey ? t(group.titleKey) : undefined}
                  >
                    {group.items.map((item) => (
                      <SettingsRow
                        key={item.id}
                        icon={item.icon}
                        iconColor={item.iconBg}
                        label={item.label}
                        chevron
                        onClick={() => {
                          setSection(item.id);
                          setMobileView("detail");
                        }}
                      />
                    ))}
                  </SettingsSectionGroup>
                ))}

                {/* Mobile Sign Out */}
                <SettingsSectionGroup>
                  <SettingsRow
                    destructive
                    icon={LogOutIcon}
                    label={t("auth.signOut")}
                    onClick={() => void handleSignOut()}
                  />
                </SettingsSectionGroup>
              </div>
            </div>

            {/* ========================================================================= */}
            {/* 2. NARROW SCREEN / MOBILE: DETAIL VIEW (二级详情页)                         */}
            {/* ========================================================================= */}
            <div
              className={cn(
                "flex flex-1 flex-col overflow-hidden bg-tone-bg sm:hidden",
                mobileView === "master" && "hidden",
              )}
            >
              {/* Mobile Detail Navigation Bar */}
              <div className="flex shrink-0 items-center justify-between border-b border-tone-border bg-tone-bg px-2 py-2">
                <Button
                  className="-ms-1 gap-0.5 px-1.5 font-medium text-tone-accent-ink hover:bg-tone-hover hover:text-tone-accent-ink [@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-2 [@media(pointer:coarse)]:after:content-['']"
                  onClick={() => setMobileView("master")}
                  size="sm"
                  variant="ghost"
                >
                  <ChevronLeftIcon className="size-5 rtl:rotate-180" />
                  <span>{t("settings.title")}</span>
                </Button>
                <h2 className="truncate px-2 font-heading text-sm font-semibold tracking-tight text-tone-ink">
                  {activeLabel}
                </h2>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onClose}
                  className="h-8 px-2.5 font-medium text-tone-accent-ink hover:bg-tone-hover hover:text-tone-accent-ink [@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-2 [@media(pointer:coarse)]:after:content-['']"
                >
                  {t("settings.done")}
                </Button>
              </div>

              {/* Mobile Detail Body */}
              <div className="flex-1 overflow-y-auto p-4">
                <div className="flex flex-col gap-4" key={section}>
                  <SettingsSectionContent
                    accountPanel={accountPanel}
                    cfUsageQuery={cfUsageQuery}
                    dataTasksQuery={dataTasksQuery}
                    isInstanceOwner={isInstanceOwner}
                    isTeamAdmin={isTeamAdmin}
                    onCreateExport={() => retryExportMutation.mutate()}
                    onRetryExport={() => retryExportMutation.mutate()}
                    retryExportIsPending={retryExportMutation.isPending}
                    section={section}
                    showVoiceSettings={showVoiceSettings}
                    t={t}
                    vectorUsageQuery={vectorUsageQuery}
                    voiceUserId={session.data?.user.id}
                  />
                </div>
              </div>
            </div>
          </>
        )}

        {isDesktop && (
          <>
            {/* ========================================================================= */}
            {/* 3. WIDE SCREEN / DESKTOP: macOS STYLE SPLIT VIEW (宽屏双栏分栏)            */}
            {/* ========================================================================= */}
            <aside className="hidden shrink-0 flex-col border-e border-tone-border bg-tone-sidebar p-3 sm:flex sm:w-64">
              <div className="flex items-center justify-between px-2 pt-1 pb-2">
                <DialogTitle className="text-base font-semibold tracking-tight text-tone-ink">
                  {t("settings.title")}
                </DialogTitle>
              </div>

              {/* Compact User Header in Sidebar */}
              <Button
                type="button"
                variant="ghost"
                onClick={() => setSection("account")}
                className={cn(
                  "mb-2 h-auto w-full justify-start gap-3 rounded-[var(--tone-radius-lg)] p-2.5 text-start font-normal text-tone-ink whitespace-normal",
                  section === "account"
                    ? "bg-tone-surface shadow-[var(--tone-shadow-xs)] ring-1 ring-tone-border hover:bg-tone-surface"
                    : "hover:bg-tone-hover",
                )}
              >
                <Avatar
                  src={
                    meQuery.data?.avatar_url ?? session.data?.user.image ?? null
                  }
                  name={
                    meQuery.data?.name ??
                    session.data?.user.name ??
                    session.data?.user.username ??
                    ""
                  }
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-sm font-semibold leading-tight text-tone-ink">
                      {meQuery.data?.name ??
                        session.data?.user.name ??
                        session.data?.user.username}
                    </p>
                    {meQuery.data?.role && (
                      <Badge variant="secondary" className="font-normal">
                        {roleLabel(meQuery.data?.role, t)}
                      </Badge>
                    )}
                  </div>
                  <div className="mt-0.5 truncate text-[13px] text-tone-ink-muted">
                    {session.data?.user.username
                      ? `@${session.data.user.username}`
                      : t("settings.group.account")}
                  </div>
                </div>
              </Button>

              {/* Sidebar Nav Items */}
              <nav className="tone-no-scrollbar flex flex-1 flex-col gap-3 overflow-y-auto py-1">
                {navGroups.map((group) => (
                  <div
                    key={group.titleKey ?? "default"}
                    className="flex flex-col gap-0.5"
                  >
                    {group.titleKey && (
                      <div className="px-2.5 pt-1.5 pb-1 text-[13px] font-medium text-tone-ink-muted">
                        {t(group.titleKey)}
                      </div>
                    )}
                    {group.items.map((item) => {
                      const active = section === item.id;
                      const Icon = item.icon;
                      return (
                        <Button
                          type="button"
                          variant="ghost"
                          key={item.id}
                          aria-current={active ? "true" : undefined}
                          onClick={() => setSection(item.id)}
                          className={cn(
                            "h-8 w-full justify-start gap-2.5 rounded-[var(--tone-radius-md)] px-2.5 text-start text-[13.5px] font-normal [&>svg]:text-tone-ink-muted",
                            active
                              ? "bg-tone-surface font-medium text-tone-ink shadow-[var(--tone-shadow-xs)] ring-1 ring-tone-border hover:bg-tone-surface [&>svg]:text-tone-accent-ink"
                              : "text-tone-ink-secondary hover:bg-tone-hover hover:text-tone-ink",
                          )}
                        >
                          <Icon className="size-4 shrink-0" />
                          <span className="flex-1 truncate">{item.label}</span>
                        </Button>
                      );
                    })}
                  </div>
                ))}
              </nav>

              {/* Desktop Sign Out */}
              <div className="mt-auto border-t border-tone-border-subtle pt-3">
                <Button
                  className="w-full justify-start gap-2.5 px-2.5 text-[13.5px] text-tone-ink-secondary hover:text-tone-ink"
                  onClick={() => void handleSignOut()}
                  variant="ghost"
                >
                  <LogOutIcon
                    data-icon="inline-start"
                    className="size-4 shrink-0"
                  />
                  {t("auth.signOut")}
                </Button>
              </div>
            </aside>

            {/* Desktop Detail Pane */}
            <section className="hidden min-w-0 flex-1 flex-col overflow-hidden bg-tone-bg sm:flex">
              {/* Desktop Detail Header */}
              <div className="flex shrink-0 items-center justify-between border-b border-tone-border px-6 py-4">
                <h2 className="font-heading text-lg font-semibold tracking-tight text-tone-ink">
                  {activeLabel}
                </h2>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={onClose}
                  aria-label={t("common.close")}
                  className="size-7 rounded-[var(--tone-radius-sm)] text-tone-ink-muted hover:text-tone-ink [@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-2 [@media(pointer:coarse)]:after:content-['']"
                >
                  <XIcon className="size-4" />
                </Button>
              </div>

              {/* Desktop Detail Body */}
              <div className="flex-1 overflow-y-auto">
                <div className="mx-auto w-full max-w-2xl px-6 py-6">
                  <div className="flex flex-col gap-4" key={section}>
                    <SettingsSectionContent
                      accountPanel={accountPanel}
                      cfUsageQuery={cfUsageQuery}
                      dataTasksQuery={dataTasksQuery}
                      isInstanceOwner={isInstanceOwner}
                      isTeamAdmin={isTeamAdmin}
                      onCreateExport={() => retryExportMutation.mutate()}
                      onRetryExport={() => retryExportMutation.mutate()}
                      retryExportIsPending={retryExportMutation.isPending}
                      section={section}
                      showVoiceSettings={showVoiceSettings}
                      t={t}
                      vectorUsageQuery={vectorUsageQuery}
                      voiceUserId={session.data?.user.id}
                    />
                  </div>
                </div>
              </div>
            </section>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function AccountPage() {
  const navigate = useNavigate({ from: "/account" });
  const { section } = useSearch({ from: "/account" });
  return (
    <AccountSettingsDialog
      initialSection={section}
      open
      onClose={() =>
        void navigate({
          search: { ...TIMELINE_SEARCH },
          to: "/",
        })
      }
    />
  );
}
