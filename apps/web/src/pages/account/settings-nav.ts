import {
  ArrowDownUpIcon,
  BellRingIcon,
  FileUpIcon,
  GaugeIcon,
  type LucideIcon,
  MicIcon,
  MonitorSmartphoneIcon,
  PaintbrushIcon,
  PuzzleIcon,
  SunMoonIcon,
  UsersIcon,
  WebhookIcon,
} from "lucide-react";
import type { TranslationKey } from "@/i18n";

export type SettingsSection =
  | "account"
  | "appearance"
  | "uploads"
  | "push"
  | "voice"
  | "usage"
  | "transfer"
  | "team"
  | "branding"
  | "plugins"
  | "integrations"
  | "connectedApps";

export type NavItem = {
  id: SettingsSection;
  icon: LucideIcon;
  iconBg: string;
  label: string;
};

export type NavGroup = {
  titleKey?: "settings.group.preferences" | "settings.group.admin";
  items: NavItem[];
};

/** The sidebar's groups for the current viewer: the voice entry appears with
 *  the voice service, and the admin group with the team-admin role. */
export function settingsNavGroups({
  t,
  showVoiceSettings,
  isTeamAdmin,
  isInstanceOwner,
}: {
  t: (key: TranslationKey) => string;
  showVoiceSettings: boolean;
  isTeamAdmin: boolean;
  isInstanceOwner: boolean;
}): NavGroup[] {
  return [
    {
      titleKey: "settings.group.preferences",
      items: [
        {
          icon: SunMoonIcon,
          iconBg: "text-tone-ink-muted",
          id: "appearance",
          label: t("settings.nav.appearance"),
        },
        {
          icon: FileUpIcon,
          iconBg: "text-tone-ink-muted",
          id: "uploads",
          label: t("settings.nav.uploads"),
        },
        {
          icon: BellRingIcon,
          iconBg: "text-tone-ink-muted",
          id: "push",
          label: t("settings.nav.push"),
        },
        ...(showVoiceSettings
          ? [
              {
                icon: MicIcon,
                iconBg: "text-tone-ink-muted",
                id: "voice" as const,
                label: t("settings.nav.voice"),
              },
            ]
          : []),
        {
          icon: GaugeIcon,
          iconBg: "text-tone-ink-muted",
          id: "usage",
          label: t("auth.tab.usage"),
        },
        {
          icon: ArrowDownUpIcon,
          iconBg: "text-tone-ink-muted",
          id: "transfer",
          label: t("settings.nav.transfer"),
        },
        {
          icon: MonitorSmartphoneIcon,
          iconBg: "text-tone-ink-muted",
          id: "connectedApps",
          label: t("settings.nav.connectedApps"),
        },
      ],
    },
    ...(isTeamAdmin
      ? [
          {
            titleKey: "settings.group.admin" as const,
            items: [
              {
                icon: UsersIcon,
                iconBg: "text-tone-ink-muted",
                id: "team" as const,
                label: t("auth.tab.admin"),
              },
              ...(isInstanceOwner
                ? [
                    {
                      icon: PaintbrushIcon,
                      iconBg: "text-tone-ink-muted",
                      id: "branding" as const,
                      label: t("auth.tab.branding"),
                    },
                    {
                      icon: PuzzleIcon,
                      iconBg: "text-tone-ink-muted",
                      id: "plugins" as const,
                      label: t("auth.tab.plugins"),
                    },
                    {
                      icon: WebhookIcon,
                      iconBg: "text-tone-ink-muted",
                      id: "integrations" as const,
                      label: t("settings.nav.integrations"),
                    },
                  ]
                : []),
            ],
          },
        ]
      : []),
  ];
}
