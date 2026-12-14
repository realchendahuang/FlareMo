import { CircleHelpIcon, type LucideIcon } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

/**
 * Replaces ambient hint copy: a small question-mark icon the user can hover (or
 * focus) to read the explanation. Keyboard and touch users get the same
 * text via the tooltip; screen readers announce the text on focus.
 */
export function InfoTip({
  text,
  icon: Icon = CircleHelpIcon,
}: {
  text: string;
  icon?: LucideIcon;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        aria-label={text}
        className="tone-focus inline-flex shrink-0 cursor-help items-center rounded-[var(--tone-radius-sm)] text-tone-ink-muted transition-colors hover:text-tone-ink"
        onClick={(e) => e.stopPropagation()}
        // biome-ignore lint/a11y/useSemanticElements: nested button is invalid HTML inside interactive settings rows
        render={<span tabIndex={0} role="button" />}
      >
        <Icon className="size-3.5" />
      </TooltipTrigger>
      <TooltipContent className="max-w-72 text-start leading-5">
        {text}
      </TooltipContent>
    </Tooltip>
  );
}
