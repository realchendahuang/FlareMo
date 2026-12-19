import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  EyeIcon,
  EyeOffIcon,
  StarIcon,
} from "lucide-react";
import { useState } from "react";
import { SettingsSectionGroup } from "@/components/settings-section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";
import { localized } from "./plugin-row";
import type { PluginSettingsState } from "./use-plugin-settings";

/** Per-card controls: order, default, visibility and the card's own options. */
export function PluginCardsManager({
  cardRows,
  busy,
  moveCard,
  toggleHidden,
  setDefault,
  setOption,
  locale,
}: {
  cardRows: PluginSettingsState["cardRows"];
  busy: boolean;
  moveCard: PluginSettingsState["moveCard"];
  toggleHidden: PluginSettingsState["toggleHidden"];
  setDefault: PluginSettingsState["setDefault"];
  setOption: PluginSettingsState["setOption"];
  locale: string;
}) {
  const { t } = useI18n();
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>(
    {},
  );
  const [drafts, setDrafts] = useState<Record<string, string | number>>({});

  const draftKey = (cardId: string, specKey: string) => `${cardId}:${specKey}`;

  return (
    <SettingsSectionGroup title={t("admin.plugins.cards")}>
      {cardRows.map((row) => {
        const isExpanded = expandedCards[row.id] === true;
        return (
          <div className="flex flex-col gap-3 px-3.5 py-2.5" key={row.id}>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p
                    className={cn(
                      "truncate text-sm font-medium",
                      row.reachable ? "text-tone-ink" : "text-tone-ink-muted",
                    )}
                  >
                    {localized(row.name, locale, row.id)}
                  </p>
                  {row.isDefault && (
                    <Badge variant="secondary">
                      {t("admin.plugins.defaultBadge")}
                    </Badge>
                  )}
                </div>
                <div className="mt-0.5 truncate text-[13px] text-tone-ink-muted">
                  {row.pluginName}
                  {!row.reachable && ` · ${t("admin.plugins.pluginOff")}`}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1 [@media(pointer:coarse)]:gap-2">
                {row.optionSpecs.length > 0 && (
                  <Button
                    aria-expanded={isExpanded}
                    aria-label={t("admin.plugins.toggleCards")}
                    className="[@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-2 [@media(pointer:coarse)]:after:content-['']"
                    size="icon-sm"
                    type="button"
                    variant="ghost"
                    onClick={() =>
                      setExpandedCards((prev) => ({
                        ...prev,
                        [row.id]: !isExpanded,
                      }))
                    }
                  >
                    <ChevronDownIcon
                      className={cn(
                        "motion-safe:transition-transform motion-safe:duration-150",
                        isExpanded && "rotate-180",
                      )}
                    />
                  </Button>
                )}
                <Button
                  aria-label={t("admin.plugins.moveUp")}
                  className="[@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-2 [@media(pointer:coarse)]:after:content-['']"
                  disabled={busy || row.hidden || row.visibleIndex <= 0}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                  onClick={() => moveCard(row.id, -1)}
                >
                  <ArrowUpIcon />
                </Button>
                <Button
                  aria-label={t("admin.plugins.moveDown")}
                  className="[@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-2 [@media(pointer:coarse)]:after:content-['']"
                  disabled={
                    busy ||
                    row.hidden ||
                    row.visibleIndex === -1 ||
                    row.visibleIndex >= row.visibleCount - 1
                  }
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                  onClick={() => moveCard(row.id, 1)}
                >
                  <ArrowDownIcon />
                </Button>
                <Button
                  aria-label={t("admin.plugins.setDefault")}
                  className="[@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-2 [@media(pointer:coarse)]:after:content-['']"
                  disabled={busy || row.hidden}
                  size="icon-sm"
                  type="button"
                  variant={row.isDefault ? "secondary" : "ghost"}
                  onClick={() => setDefault(row.id)}
                >
                  <StarIcon />
                </Button>
                <Button
                  aria-label={
                    row.hidden
                      ? t("admin.plugins.show")
                      : t("admin.plugins.hide")
                  }
                  className="[@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-2 [@media(pointer:coarse)]:after:content-['']"
                  disabled={busy}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                  onClick={() => toggleHidden(row.id)}
                >
                  {row.hidden ? <EyeOffIcon /> : <EyeIcon />}
                </Button>
              </div>
            </div>
            {row.optionSpecs.length > 0 && isExpanded && (
              <div className="flex flex-col gap-2 border-t border-tone-border-subtle pt-3">
                {row.optionSpecs.map((spec) => {
                  const value = row.options[spec.key];
                  const labelText = localized(spec.label, locale, spec.key);
                  const controlId = `plugin-opt-${row.id}-${spec.key}`;
                  const key = draftKey(row.id, spec.key);
                  return (
                    <div
                      className="flex items-center justify-between gap-3"
                      key={spec.key}
                    >
                      <label
                        className="text-[13px] text-tone-ink-muted"
                        htmlFor={controlId}
                      >
                        {labelText}
                      </label>
                      {spec.type === "boolean" && (
                        <Switch
                          aria-label={labelText}
                          checked={value === true}
                          disabled={busy}
                          id={controlId}
                          onCheckedChange={(checked) =>
                            setOption(row.id, spec.key, checked)
                          }
                        />
                      )}
                      {spec.type === "text" && (
                        <Input
                          aria-label={labelText}
                          className="h-8 w-44 [@media(pointer:coarse)]:min-h-11"
                          id={controlId}
                          maxLength={spec.maxLength ?? 500}
                          value={
                            key in drafts
                              ? String(drafts[key])
                              : typeof value === "string"
                                ? value
                                : ""
                          }
                          onBlur={() => {
                            if (!(key in drafts)) return;
                            const next = String(drafts[key]);
                            setDrafts((prev) => {
                              const copy = { ...prev };
                              delete copy[key];
                              return copy;
                            });
                            if (
                              next !== (typeof value === "string" ? value : "")
                            ) {
                              setOption(row.id, spec.key, next);
                            }
                          }}
                          onChange={(event) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [key]: event.target.value,
                            }))
                          }
                          onKeyDown={(event) => {
                            if (
                              event.key === "Enter" &&
                              !event.nativeEvent.isComposing &&
                              event.keyCode !== 229
                            ) {
                              event.currentTarget.blur();
                            }
                          }}
                        />
                      )}
                      {spec.type === "color" && (
                        <Input
                          aria-label={labelText}
                          className="size-8 cursor-pointer bg-transparent p-0.5"
                          disabled={busy}
                          id={controlId}
                          type="color"
                          value={typeof value === "string" ? value : "#000000"}
                          onChange={(event) =>
                            setOption(row.id, spec.key, event.target.value)
                          }
                        />
                      )}
                      {spec.type === "number" && (
                        <Input
                          aria-label={labelText}
                          className="h-8 w-24 tone-tabular [@media(pointer:coarse)]:min-h-11"
                          id={controlId}
                          max={spec.max}
                          min={spec.min}
                          step={spec.step}
                          type="number"
                          value={
                            key in drafts
                              ? String(drafts[key])
                              : typeof value === "number"
                                ? value
                                : 0
                          }
                          onBlur={() => {
                            if (!(key in drafts)) return;
                            const next = Number(drafts[key]);
                            setDrafts((prev) => {
                              const copy = { ...prev };
                              delete copy[key];
                              return copy;
                            });
                            if (
                              !Number.isNaN(next) &&
                              next !== (typeof value === "number" ? value : 0)
                            ) {
                              setOption(row.id, spec.key, next);
                            }
                          }}
                          onChange={(event) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [key]: event.target.value,
                            }))
                          }
                          onKeyDown={(event) => {
                            if (
                              event.key === "Enter" &&
                              !event.nativeEvent.isComposing &&
                              event.keyCode !== 229
                            ) {
                              event.currentTarget.blur();
                            }
                          }}
                        />
                      )}
                      {spec.type === "enum" && (
                        <div className="shrink-0">
                          <Select
                            aria-label={labelText}
                            className="h-8 w-auto min-w-28 py-0 [@media(pointer:coarse)]:min-h-11"
                            disabled={busy}
                            id={controlId}
                            value={typeof value === "string" ? value : ""}
                            onChange={(event) =>
                              setOption(row.id, spec.key, event.target.value)
                            }
                          >
                            {spec.choices.map((choice) => (
                              <option key={choice.value} value={choice.value}>
                                {localized(choice.label, locale, choice.value)}
                              </option>
                            ))}
                          </Select>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </SettingsSectionGroup>
  );
}
