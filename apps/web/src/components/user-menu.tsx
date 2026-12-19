import {
  BellIcon,
  CheckIcon,
  ChevronDownIcon,
  DownloadIcon,
  LanguagesIcon,
  LogOutIcon,
  MonitorIcon,
  MoonIcon,
  RefreshCwIcon,
  SettingsIcon,
  SunIcon,
  UploadIcon,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import type { CurrentFlareMoUser } from "@/api";
import {
  NotificationList,
  useNotifications,
} from "@/components/notification-bell";
import { useTheme } from "@/components/theme-provider";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  UpdateStatusDialog,
  useUpdateStatus,
} from "@/components/update-status";
import { useSignOut } from "@/hooks/use-sign-out";
import { LOCALE_LABELS, type Locale, SUPPORTED_LOCALES, useI18n } from "@/i18n";

// The sidebar's single identity affordance, flomo-style: the topbar shows
// only the member's name; email, settings, notifications, update check and
// sign-out all live inside this menu. No logo, no avatars, no icon row.
export function UserMenu({
  user,
  onExport,
  onImportFile,
  onOpenSettings,
}: {
  user?: CurrentFlareMoUser | null;
  /** Data transfer lives here, with the account, not as bare icons. */
  onExport?: () => Promise<void>;
  onImportFile?: (bundle: unknown) => Promise<void>;
  onOpenSettings: () => void;
}) {
  const { locale, setLocale, t } = useI18n();
  const importInputRef = useRef<HTMLInputElement>(null);
  const { theme, setTheme } = useTheme();
  const [updateOpen, setUpdateOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const { appInfo, updateAvailable } = useUpdateStatus();
  const { unreadCount } = useNotifications();

  const label = user
    ? user.name || user.username || user.email
    : t("auth.accountTitle");
  const triggerAriaLabel = [
    label,
    unreadCount > 0 ? `${t("notifications.title")} ${unreadCount}` : null,
    updateAvailable ? t("pwa.updateAvailable") : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const handleSignOut = useSignOut();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              aria-label={triggerAriaLabel}
              className="relative h-7 max-w-full gap-1.5 px-1.5 sm:max-w-[14rem]"
              size="sm"
              variant="ghost"
            >
              {user ? (
                <>
                  <Avatar
                    className="size-4.5 shrink-0"
                    name={user.name || user.username}
                    size="xs"
                    src={user.avatar_url}
                  />
                  <span className="min-w-0 truncate font-medium">
                    {user.name || user.username || user.email}
                  </span>
                </>
              ) : (
                <>
                  <span
                    aria-hidden="true"
                    className="size-4.5 shrink-0 rounded-[var(--tone-radius-pill)] bg-tone-subtle"
                  />
                  <span
                    aria-hidden="true"
                    className="h-4 w-20 rounded-[var(--tone-radius-sm)] bg-tone-subtle"
                  />
                </>
              )}
              <ChevronDownIcon className="size-3 shrink-0 text-tone-ink-muted" />
              {unreadCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -top-0.5 -end-0.5 size-1.5 rounded-[var(--tone-radius-pill)] bg-tone-accent"
                />
              )}
            </Button>
          }
        />
        <DropdownMenuContent align="start" className="w-64">
          {user && (
            <>
              <DropdownMenuLabel className="font-normal">
                <div className="flex items-center gap-2.5 py-0.5">
                  <Avatar
                    className="size-8 shrink-0"
                    name={user.name || user.username}
                    size="md"
                    src={user.avatar_url}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-sm text-tone-ink">
                      {user.name || user.username}
                    </p>
                    {user.email && (
                      <span className="block truncate text-xs text-tone-ink-muted">
                        {user.email}
                      </span>
                    )}
                  </div>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem onClick={onOpenSettings}>
            <SettingsIcon />
            {t("auth.accountTitle")}
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              {theme === "light" ? (
                <SunIcon />
              ) : theme === "dark" ? (
                <MoonIcon />
              ) : (
                <MonitorIcon />
              )}
              <span className="min-w-0 flex-1 truncate">
                {t("theme.title")}
              </span>
              <span className="text-xs text-tone-ink-muted">
                {theme === "light"
                  ? t("theme.light")
                  : theme === "dark"
                    ? t("theme.dark")
                    : t("theme.system")}
              </span>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuItem onClick={() => setTheme("system")}>
                <MonitorIcon />
                <span className="flex-1">{t("theme.system")}</span>
                {theme === "system" && <CheckIcon className="ms-auto" />}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setTheme("light")}>
                <SunIcon />
                <span className="flex-1">{t("theme.light")}</span>
                {theme === "light" && <CheckIcon className="ms-auto" />}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setTheme("dark")}>
                <MoonIcon />
                <span className="flex-1">{t("theme.dark")}</span>
                {theme === "dark" && <CheckIcon className="ms-auto" />}
              </DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          {/* Language lives here with appearance, not alone at the foot of
              the sidebar. */}
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <LanguagesIcon />
              <span className="min-w-0 flex-1 truncate">
                {t("language.toggle")}
              </span>
              <span className="text-xs text-tone-ink-muted">
                {LOCALE_LABELS[locale]}
              </span>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {SUPPORTED_LOCALES.map((next: Locale) => (
                <DropdownMenuItem key={next} onClick={() => setLocale(next)}>
                  <span className="flex-1">{LOCALE_LABELS[next]}</span>
                  {next === locale && <CheckIcon className="ms-auto" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuItem onClick={() => setNotificationsOpen(true)}>
            <BellIcon />
            <span className="min-w-0 flex-1 truncate">
              {t("notifications.title")}
            </span>
            {unreadCount > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-[var(--tone-radius-pill)] bg-tone-accent px-1.5 font-sans text-xs font-medium text-[var(--tone-ink-on-accent)] tone-tabular">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </DropdownMenuItem>
          {/* Settings-ish rows, then data in and out, then sign out. */}
          <DropdownMenuSeparator />
          {onExport && (
            <DropdownMenuItem onClick={() => void onExport()}>
              <DownloadIcon />
              {t("common.export")}
            </DropdownMenuItem>
          )}
          {onImportFile && (
            <DropdownMenuItem onClick={() => importInputRef.current?.click()}>
              <UploadIcon />
              {t("common.import")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => setUpdateOpen(true)}>
            <RefreshCwIcon />
            <span className="min-w-0 flex-1 truncate">
              {t("update.checkUpdates")}
            </span>
            <span className="flex shrink-0 items-center gap-1.5 font-mono text-xs text-tone-ink-muted">
              {appInfo ? `v${appInfo.version}` : null}
              {updateAvailable && (
                <>
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-[var(--tone-radius-pill)] bg-tone-accent"
                  />
                  <span className="sr-only">{t("pwa.updateAvailable")}</span>
                </>
              )}
            </span>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => void handleSignOut()}>
            <LogOutIcon />
            {t("auth.signOut")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog onOpenChange={setNotificationsOpen} open={notificationsOpen}>
        <DialogContent className="gap-3">
          <DialogHeader>
            <DialogTitle>{t("notifications.title")}</DialogTitle>
          </DialogHeader>
          <div className="-mx-1 max-h-[60vh] overflow-y-auto px-1">
            <NotificationList onNavigate={() => setNotificationsOpen(false)} />
          </div>
        </DialogContent>
      </Dialog>

      <UpdateStatusDialog onOpenChange={setUpdateOpen} open={updateOpen} />
      {onImportFile && (
        <input
          accept="application/json"
          aria-hidden="true"
          className="hidden"
          ref={importInputRef}
          tabIndex={-1}
          type="file"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            try {
              const text = await file.text();
              void onImportFile(JSON.parse(text) as unknown);
            } catch {
              toast.error(t("toast.invalidImport"));
            }
          }}
        />
      )}
    </>
  );
}
