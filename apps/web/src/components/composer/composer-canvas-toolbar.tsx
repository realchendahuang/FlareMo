import type { Editor } from "@tiptap/react";
import {
  BoldIcon,
  CalendarPlusIcon,
  CheckSquareIcon,
  CodeIcon,
  HashIcon,
  Heading2Icon,
  Heading3Icon,
  ImageIcon,
  ItalicIcon,
  ListIcon,
  ListOrderedIcon,
  MicIcon,
  MinusIcon,
  QuoteIcon,
  StrikethroughIcon,
  TableIcon,
} from "lucide-react";
import { type MouseEvent, useEffect, useId, useRef, useState } from "react";
import { FORMAT_SHORTCUTS } from "@/components/composer/format-actions";
import { ToolButton, ToolDivider } from "@/components/composer/tool-button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n";
import { todayKey } from "@/lib/calendar-date";

/** True while tools are cut off past the rail's trailing edge. */
function hasMoreToEnd(rail: HTMLElement) {
  return Math.abs(rail.scrollLeft) + rail.clientWidth < rail.scrollWidth - 1;
}

/** Format flags mirrored from the editor's selection on every transaction. */
export type CanvasActiveFormats = {
  h2: boolean;
  h3: boolean;
  bold: boolean;
  italic: boolean;
  strike: boolean;
  code: boolean;
  quote: boolean;
  bulletList: boolean;
  orderedList: boolean;
  taskList: boolean;
};

const keepSelection = (event: MouseEvent) => event.preventDefault();

/**
 * Professional writing toolbar of the focus canvas' bottom bar: headings,
 * inline marks, blocks, lists, then tag/attachment/date/voice. Every editor
 * action goes through `withEditor`, which no-ops while a submission is
 * pending. The rail scrolls horizontally on narrow screens with an edge fade.
 */
export function ComposerCanvasToolbar({
  activeFormats,
  isPending,
  voiceActive,
  captureAvailable,
  withEditor,
  onAddFiles,
  onStartVoice,
}: {
  activeFormats: CanvasActiveFormats;
  isPending: boolean;
  voiceActive: boolean;
  captureAvailable: boolean;
  withEditor: (action: (editor: Editor) => void) => void;
  /** Appends picked files to the draft. */
  onAddFiles: (files: File[]) => void;
  /** Starts a voice capture session; the caller owns the controller. */
  onStartVoice: () => void;
}) {
  const { t } = useI18n();
  const attachmentInputId = `flaremo-canvas-attachment-${useId()}`;
  const railRef = useRef<HTMLDivElement | null>(null);
  const [hasMoreToRight, setHasMoreToRight] = useState(false);
  useEffect(() => {
    const rail = railRef.current;
    if (!rail || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() =>
      setHasMoreToRight(hasMoreToEnd(rail)),
    );
    observer.observe(rail);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      className="tone-no-scrollbar flex min-w-0 items-center gap-0.5 overflow-x-auto py-0.5 data-[overflow=true]:[mask-image:linear-gradient(to_right,black_calc(100%-20px),transparent)] sm:gap-1 rtl:data-[overflow=true]:[mask-image:linear-gradient(to_left,black_calc(100%-20px),transparent)]"
      data-overflow={hasMoreToRight ? "true" : undefined}
      onScroll={(event) => setHasMoreToRight(hasMoreToEnd(event.currentTarget))}
      ref={railRef}
    >
      {/* Headings */}
      <ToolButton
        active={activeFormats.h2}
        disabled={isPending}
        label={t("article.toolH2")}
        onMouseDown={keepSelection}
        onClick={() =>
          withEditor((editor) => {
            editor.chain().focus().toggleHeading({ level: 2 }).run();
          })
        }
      >
        <Heading2Icon />
      </ToolButton>
      <ToolButton
        active={activeFormats.h3}
        disabled={isPending}
        label={t("article.toolH3")}
        onMouseDown={keepSelection}
        onClick={() =>
          withEditor((editor) => {
            editor.chain().focus().toggleHeading({ level: 3 }).run();
          })
        }
      >
        <Heading3Icon />
      </ToolButton>

      <ToolDivider />

      {/* Inline formatting */}
      <ToolButton
        active={activeFormats.bold}
        disabled={isPending}
        label={t("article.toolBold")}
        shortcut={FORMAT_SHORTCUTS.bold}
        onMouseDown={keepSelection}
        onClick={() =>
          withEditor((editor) => {
            editor.chain().focus().toggleBold().run();
          })
        }
      >
        <BoldIcon />
      </ToolButton>
      <ToolButton
        active={activeFormats.italic}
        disabled={isPending}
        label={t("article.toolItalic")}
        shortcut={FORMAT_SHORTCUTS.italic}
        onMouseDown={keepSelection}
        onClick={() =>
          withEditor((editor) => {
            editor.chain().focus().toggleItalic().run();
          })
        }
      >
        <ItalicIcon />
      </ToolButton>
      <ToolButton
        active={activeFormats.strike}
        disabled={isPending}
        label={t("article.toolStrike")}
        shortcut={FORMAT_SHORTCUTS.strike}
        onMouseDown={keepSelection}
        onClick={() =>
          withEditor((editor) => {
            editor.chain().focus().toggleStrike().run();
          })
        }
      >
        <StrikethroughIcon />
      </ToolButton>
      <ToolButton
        active={activeFormats.code}
        disabled={isPending}
        label={t("article.toolCode")}
        shortcut={FORMAT_SHORTCUTS.code}
        onMouseDown={keepSelection}
        onClick={() =>
          withEditor((editor) => {
            editor.chain().focus().toggleCode().run();
          })
        }
      >
        <CodeIcon />
      </ToolButton>

      <ToolDivider />

      {/* Blocks: Quote, Rule, Table */}
      <ToolButton
        active={activeFormats.quote}
        disabled={isPending}
        label={t("article.toolQuote")}
        shortcut={FORMAT_SHORTCUTS.quote}
        onMouseDown={keepSelection}
        onClick={() =>
          withEditor((editor) => {
            editor.chain().focus().toggleBlockquote().run();
          })
        }
      >
        <QuoteIcon />
      </ToolButton>
      <ToolButton
        disabled={isPending}
        label={t("article.toolRule")}
        onMouseDown={keepSelection}
        onClick={() =>
          withEditor((editor) => {
            editor.chain().focus().setHorizontalRule().run();
          })
        }
      >
        <MinusIcon />
      </ToolButton>
      <ToolButton
        disabled={isPending}
        label={t("article.toolTable")}
        onMouseDown={keepSelection}
        onClick={() =>
          withEditor((editor) => {
            editor
              .chain()
              .focus()
              .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
              .run();
          })
        }
      >
        <TableIcon />
      </ToolButton>

      <ToolDivider />

      {/* Lists */}
      <ToolButton
        active={activeFormats.bulletList}
        disabled={isPending}
        label={t("article.toolBulletList")}
        onMouseDown={keepSelection}
        onClick={() =>
          withEditor((editor) => {
            editor.chain().focus().toggleBulletList().run();
          })
        }
      >
        <ListIcon />
      </ToolButton>
      <ToolButton
        active={activeFormats.orderedList}
        disabled={isPending}
        label={t("article.toolOrderedList")}
        onMouseDown={keepSelection}
        onClick={() =>
          withEditor((editor) => {
            editor.chain().focus().toggleOrderedList().run();
          })
        }
      >
        <ListOrderedIcon />
      </ToolButton>
      <ToolButton
        active={activeFormats.taskList}
        disabled={isPending}
        label={t("article.toolTaskList")}
        onMouseDown={keepSelection}
        onClick={() =>
          withEditor((editor) => {
            editor.chain().focus().toggleTaskList().run();
          })
        }
      >
        <CheckSquareIcon />
      </ToolButton>

      <ToolDivider />

      {/* Tag, Attachments, Date & Voice */}
      <ToolButton
        disabled={isPending}
        label={t("composer.addTag")}
        onMouseDown={keepSelection}
        onClick={() =>
          withEditor((editor) => {
            editor
              .chain()
              .focus()
              .insertContentAt(editor.state.selection.to, "#")
              .run();
          })
        }
      >
        <HashIcon />
      </ToolButton>
      <ToolButton
        disabled={isPending}
        label={t("composer.addAttachment")}
        render={<label htmlFor={attachmentInputId} />}
      >
        <ImageIcon />
        <Input
          className="hidden"
          id={attachmentInputId}
          multiple
          type="file"
          disabled={isPending}
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            if (files.length === 0) return;
            onAddFiles(files);
          }}
        />
      </ToolButton>
      <ToolButton
        disabled={isPending}
        label={t("composer.insertDate")}
        onMouseDown={keepSelection}
        onClick={() =>
          withEditor((editor) => {
            const today = todayKey();
            editor.chain().focus().insertContent(`${today} `).run();
          })
        }
      >
        <CalendarPlusIcon />
      </ToolButton>
      {captureAvailable && (
        <ToolButton
          active={voiceActive}
          disabled={isPending}
          label={t("composer.voice")}
          onClick={() => {
            if (voiceActive) return;
            onStartVoice();
          }}
        >
          <MicIcon />
        </ToolButton>
      )}
    </div>
  );
}
