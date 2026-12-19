import { DownloadIcon, PauseIcon, PlayIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Toggle } from "@/components/ui/toggle";
import { useI18n } from "@/i18n";
import { formatClock } from "@/lib/transcript";
import { cn, formatBytes } from "@/lib/utils";
import { useReadingAudio } from "./reading-audio-provider";

const RATES = [1, 1.25, 1.5, 2];

/**
 * Sticky transport for a transcript read. It stays in view while the body
 * scrolls, which is the whole point of pairing audio with long text.
 */
export function ReadingAudioBar({ className }: { className?: string }) {
  const { t } = useI18n();
  const audio = useReadingAudio();
  if (!audio?.track) return null;

  const { track, playing, currentTime, duration, rate, follow, errored } =
    audio;
  const hasDuration = Number.isFinite(duration) && duration > 0;
  const max = hasDuration ? duration : 1;

  return (
    <div
      className={cn(
        "tone-glass-floating sticky top-2 z-[var(--tone-z-sticky)] flex flex-col gap-1.5 rounded-[var(--tone-radius-lg)] border border-tone-border px-3 py-2.5",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button
          aria-label={playing ? t("reading.pause") : t("reading.play")}
          className="shrink-0"
          onClick={audio.toggle}
          size="icon-sm"
          variant="brand"
        >
          {playing ? <PauseIcon /> : <PlayIcon />}
        </Button>

        <span
          className="shrink-0 font-sans text-xs text-tone-ink-muted tone-tabular"
          data-testid="reading-time"
        >
          {hasDuration
            ? `${formatClock(currentTime)} / ${formatClock(duration)}`
            : formatClock(currentTime)}
        </span>

        <Slider
          aria-label={t("reading.seek")}
          className="order-3 mx-1 min-w-full flex-1 sm:order-none sm:min-w-28"
          disabled={!hasDuration}
          max={max}
          onValueChange={(value) =>
            audio.seek(Array.isArray(value) ? value[0] : value)
          }
          step={1}
          value={[hasDuration ? Math.min(currentTime, max) : 0]}
        />

        <div className="ms-auto flex shrink-0 items-center gap-1 sm:ms-0">
          <Button
            aria-label={t("reading.rate", { rate })}
            className="h-7 min-w-11 px-2 font-sans text-xs tone-tabular"
            onClick={() => {
              const idx = RATES.indexOf(rate);
              audio.setRate(RATES[(idx + 1) % RATES.length] ?? 1);
            }}
            size="sm"
            type="button"
            variant="ghost"
          >
            {rate}×
          </Button>
          <Toggle
            aria-label={t("reading.follow")}
            className="h-7 px-2 text-xs [@media(any-pointer:coarse)]:min-h-11"
            onPressedChange={audio.setFollow}
            pressed={follow}
            size="sm"
          >
            {t("reading.followShort")}
          </Toggle>
        </div>
      </div>

      {errored && (
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm text-[var(--tone-danger-ink)]">
            {t("reading.audioUnavailable")}
          </p>
          <Button
            className="[@media(any-pointer:coarse)]:min-h-11"
            onClick={audio.retry}
            size="xs"
            type="button"
            variant="outline"
          >
            {t("common.retry")}
          </Button>
        </div>
      )}

      {/* The active file with its download entry — shown even for a single
          track, which is the common case and the only place the audio file
          remains reachable in the article layout. */}
      <div className="flex flex-wrap items-center gap-1.5">
        <a
          aria-label={t("reading.downloadAudio")}
          className="tone-focus flex min-w-0 max-w-56 items-center gap-1.5 rounded-[var(--tone-radius-sm)] bg-tone-subtle px-2 py-0.5 text-xs text-tone-ink-muted transition-colors hover:bg-tone-hover hover:text-tone-ink [@media(any-pointer:coarse)]:min-h-11"
          href={track.downloadUrl}
          title={`${track.filename} · ${formatBytes(track.sizeBytes)}`}
        >
          <DownloadIcon className="size-3 shrink-0" />
          <span className="min-w-0 truncate">{track.filename}</span>
        </a>
        {audio.tracks.length > 1 &&
          audio.tracks.map((item) => (
            <Button
              aria-pressed={item.id === track.id}
              className={cn(
                "h-auto max-w-56 truncate rounded-[var(--tone-radius-sm)] px-2 py-0.5 text-xs font-normal [@media(any-pointer:coarse)]:min-h-11",
                item.id === track.id
                  ? "bg-tone-accent-soft text-tone-accent-ink hover:bg-tone-accent-soft"
                  : "bg-tone-subtle text-tone-ink-muted hover:bg-tone-hover hover:text-tone-ink",
              )}
              key={item.id}
              onClick={() => audio.selectTrack(item.id)}
              size="xs"
              type="button"
              variant="ghost"
            >
              {item.filename}
            </Button>
          ))}
      </div>
    </div>
  );
}
