import type { Editor } from "@tiptap/react";
import { Suspense, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { MemoVisibility } from "@/api";
import {
  extractNonImageFiles,
  filterAcceptedComposerFiles,
  hasFileTransfer,
} from "@/components/composer/attachment-upload-helpers";
import { ComposerFileChips } from "@/components/composer/composer-file-chips";
import { ComposerFocusCanvas } from "@/components/composer/composer-focus-canvas-lazy";
import { ComposerScheduleChip } from "@/components/composer/composer-schedule-menu";
import {
  ComposerMentionSuggestions,
  ComposerTagSuggestions,
  ComposerWikiSuggestions,
} from "@/components/composer/composer-suggestion-lists";
import { ComposerToolbar } from "@/components/composer/composer-toolbar";
import { ComposerVisibilityMenu } from "@/components/composer/composer-visibility-menu";
import {
  type ActiveFormats,
  NO_ACTIVE_FORMATS,
  readActiveFormats,
  sameActiveFormats,
} from "@/components/composer/format-actions";
import { VoiceCaptureBar } from "@/components/composer/voice-capture-bar";
import {
  getLoadedRichComposerEditor,
  isRichComposerLoaded,
  loadRichComposerEditor,
} from "@/components/rich-composer-editor-lazy";
import { useComposerSuggestions } from "@/hooks/use-composer-suggestions";
import { useComposerVoice } from "@/hooks/use-composer-voice";
import { useInlineImageUploads } from "@/hooks/use-inline-image-uploads";
import { useI18n } from "@/i18n";
import { extractImageFiles } from "@/lib/image-insert";
import type { MemoCaptureInput } from "@/lib/local-memo-capture";
import { extractTags } from "@/lib/memo";
import { scheduledTaskTitles } from "@/lib/memo-schedule";
import { countMemoImages } from "@/lib/memo-submission";
import type { TagSuggestion } from "@/lib/tag-autocomplete";

type MemoComposerProps = {
  draft: MemoCaptureInput;
  isPending: boolean;
  /** Rendered only when the viewer holds a team membership. */
  showVisibility?: boolean;
  /** Known tags with usage counts, powering the "#" autocomplete. */
  tags?: TagSuggestion[];
  /** Streaming/batch ASR is configured on the instance. */
  captureAvailable?: boolean;
  onDraftChange: (draft: MemoCaptureInput) => void;
  onSubmit: (input: MemoCaptureInput) => Promise<void>;
  onVisibilityChange?: (visibility: MemoVisibility) => void;
};

/**
 * The single memo composer: rich text body, inline image uploads, the two
 * autocompletes, quick voice capture, and the submit rail. The behaviour lives
 * in three hooks (voice session, inline uploads, suggestions); this component
 * only wires them together and owns the layout.
 */
export function MemoComposer({
  draft,
  isPending,
  showVisibility = false,
  tags,
  captureAvailable = false,
  onDraftChange,
  onSubmit,
  onVisibilityChange,
}: MemoComposerProps) {
  const { t } = useI18n();
  const editorRef = useRef<Editor | null>(null);
  const facadeRef = useRef<HTMLTextAreaElement | null>(null);
  const facadePasteCleanupRef = useRef<(() => void) | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const dragDepthRef = useRef(0);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [isFullscreenOpen, setIsFullscreenOpen] = useState(false);
  // Latch mount so closing the focus canvas keeps Base UI's exit animation.
  const [fullscreenMounted, setFullscreenMounted] = useState(false);
  // Defer mounting TipTap (~535KB raw / ~164KB gz) until the user shows
  // intent to write or a non-empty draft restores. While the chunk loads, the
  // lightweight `<textarea>` facade stays mounted and interactive so zero
  // keystrokes or IME sessions are dropped.
  const [editorReady, setEditorReady] = useState(isRichComposerLoaded);
  const isComposingFacadeRef = useRef(false);
  const chunkResolvedWhileComposingRef = useRef(false);
  const handoffFocusRef = useRef(false);
  const pendingEditorActionRef = useRef<((editor: Editor) => void) | null>(
    null,
  );
  const pendingImageFilesRef = useRef<File[] | null>(null);
  const activatingRef = useRef(false);

  const activateRichEditor = (options?: { focus?: boolean }) => {
    if (options?.focus) handoffFocusRef.current = true;
    if (editorReady) return;
    if (isRichComposerLoaded()) {
      if (isComposingFacadeRef.current) {
        chunkResolvedWhileComposingRef.current = true;
      } else {
        setEditorReady(true);
      }
      return;
    }
    if (activatingRef.current) return;
    activatingRef.current = true;
    void loadRichComposerEditor()
      .then(() => {
        activatingRef.current = false;
        if (isComposingFacadeRef.current) {
          chunkResolvedWhileComposingRef.current = true;
        } else {
          setEditorReady(true);
        }
      })
      .catch(() => {
        activatingRef.current = false;
      });
  };

  // Non-empty restored drafts (e.g. reload recovery) upgrade immediately so
  // rich formatting and markdown render faithfully.
  useEffect(() => {
    if (!editorReady && draft.content.length > 0) {
      activateRichEditor({ focus: false });
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only upgrade when non-empty content appears before TipTap is mounted
  }, [draft.content, editorReady]);
  // Toolbar highlight for the selection; only re-renders when a flag flips.
  const [activeFormats, setActiveFormats] =
    useState<ActiveFormats>(NO_ACTIVE_FORMATS);
  const syncActiveFormats = (editor: Editor) => {
    const next = readActiveFormats(editor);
    setActiveFormats((current) =>
      sameActiveFormats(current, next) ? current : next,
    );
  };
  const canSubmit = Boolean(draft.content.trim() || draft.files.length > 0);
  // Idle state shrinks to one line (flomo-style): unfocused and empty. Focus
  // or any content expands the editor back to full height.
  const [isComposerFocused, setIsComposerFocused] = useState(false);
  const isCompact = !isComposerFocused && !canSubmit && !isPending;
  // Sending locks the editor (contenteditable=false), which blurs it. That
  // blur is not the author leaving: keep the box expanded and hand the caret
  // back once the send settles, so the next note can be typed straight away.
  const isPendingRef = useRef(isPending);
  isPendingRef.current = isPending;
  const refocusAfterSendRef = useRef(false);
  useEffect(() => {
    if (isPending || !refocusAfterSendRef.current) return;
    refocusAfterSendRef.current = false;
    editorRef.current?.commands.focus("end");
  }, [isPending]);
  // Uploads read the latest draft through a ref: the async chain would
  // otherwise insert into a stale closure while the user keeps typing.
  const draftRef = useRef(draft);
  draftRef.current = draft;

  // All edits rebuild from draftRef, not the render-time prop: an inline
  // upload chain can land between the render and this event, and building
  // from the old prop would silently drop the chain's inserted markdown.
  const commitDraft = (patch: Partial<MemoCaptureInput>) => {
    const next = { ...draftRef.current, ...patch };
    draftRef.current = next;
    onDraftChange(next);
  };

  const { isUploadingImages, enqueueInlineUploads, preuploadMarkdownRef } =
    useInlineImageUploads({ editorRef, draftRef, commitDraft });

  const appendDraftFiles = (incoming: File[]) => {
    if (incoming.length === 0 || isPendingRef.current) return;
    const current = draftRef.current;
    const { accepted, errorKeys } = filterAcceptedComposerFiles({
      incoming,
      existingFileCount:
        current.files.length +
        (current.preuploadedAttachmentNames?.length ?? 0),
      existingImageCount: countMemoImages(current),
    });
    for (const key of errorKeys) toast.error(t(key));
    if (accepted.length === 0) return;
    commitDraft({ files: [...current.files, ...accepted] });
  };

  const handleInlineImageFiles = (files: File[], position: number) => {
    if (files.length === 0 || isPendingRef.current) return;
    const current = draftRef.current;
    const { accepted, errorKeys } = filterAcceptedComposerFiles({
      incoming: files,
      existingFileCount:
        current.files.length +
        (current.preuploadedAttachmentNames?.length ?? 0),
      existingImageCount: countMemoImages(current),
    });
    for (const key of errorKeys) toast.error(t(key));
    if (accepted.length === 0) return;
    enqueueInlineUploads(accepted, position);
  };

  const updateContent = (content: string) => {
    // Drop preuploaded entries whose inline reference was deleted, so sending
    // never re-binds an image the author removed from the text.
    const kept = draftRef.current.preuploadedAttachmentNames?.filter((name) => {
      const markdown = preuploadMarkdownRef.current.get(name);
      // Names without a tracked markdown (restored drafts) stay bound.
      return !markdown || content.includes(markdown);
    });
    commitDraft({
      content,
      tags: extractTags(content),
      preuploadedAttachmentNames: kept,
    });
  };

  // The draft writer goes through a ref so the voice session's review effect
  // never re-runs on every keystroke.
  const updateContentRef = useRef(updateContent);
  updateContentRef.current = updateContent;

  const {
    setActiveTagToken,
    setActiveWikiToken,
    handleSuggestionKeyDown,
    activeIndex: suggestionIndex,
    setActiveIndex: setSuggestionIndex,
    anchor: suggestionAnchor,
    tagSuggestions,
    showTagSuggestions,
    acceptTagSuggestion,
    wikiSuggestions,
    showWikiSuggestions,
    acceptWikiSuggestion,
    setActiveMentionToken,
    mentionSuggestions,
    showMentionSuggestions,
    acceptMentionSuggestion,
  } = useComposerSuggestions({
    editorRef,
    containerRef: formRef,
    isPending,
    tags,
    // Mentions only reach someone in a shared space.
    mentions: showVisibility,
  });

  const { capture, captureController, voiceActive, now } = useComposerVoice({
    draftRef,
    updateContentRef,
  });

  const submit = async () => {
    // Images still uploading have no reference in the content yet; sending
    // now would lose them to the orphan GC. A live voice session belongs to
    // the draft in progress, not to a memo being sent.
    if (!canSubmit || isUploadingImages || voiceActive) {
      return;
    }
    refocusAfterSendRef.current = Boolean(
      formRef.current?.contains(document.activeElement),
    );
    try {
      await onSubmit(draft);
    } catch {
      // The mutation owns user-facing error feedback; keep the draft intact.
    }
  };
  const withEditor = (action: (editor: Editor) => void) => {
    if (isPending) return;
    const editor = editorRef.current;
    if (!editor) {
      pendingEditorActionRef.current = action;
      activateRichEditor({ focus: true });
      return;
    }
    action(editor);
  };

  const handleRichEditorReady = (editor: Editor) => {
    const pendingAction = pendingEditorActionRef.current;
    if (pendingAction) {
      pendingEditorActionRef.current = null;
      pendingAction(editor);
    }
    const pendingImages = pendingImageFilesRef.current;
    if (pendingImages && pendingImages.length > 0) {
      pendingImageFilesRef.current = null;
      // Place facade-queued images at the end of the synced document rather
      // than pos 1 (before autoFocus has moved the caret to the end).
      const insertPos = Math.min(
        Math.max(1, editor.state.doc.content.size - 1),
        editor.state.doc.content.size,
      );
      handleInlineImageFiles(pendingImages, insertPos);
    }
    // Clear the handoff latch on the next animation frame after TipTap's
    // autoFocus lands so a normal subsequent blur collapses the composer.
    if (handoffFocusRef.current) {
      window.requestAnimationFrame(() => {
        handoffFocusRef.current = false;
      });
    }
  };

  const handleFacadePasteRef = useRef<(event: ClipboardEvent) => void>(
    () => undefined,
  );
  handleFacadePasteRef.current = (event: ClipboardEvent) => {
    const images = extractImageFiles(event.clipboardData?.files ?? []);
    if (images.length === 0) return;
    event.preventDefault();
    const editor = editorRef.current;
    if (editor) {
      const insertPos = Math.min(
        Math.max(1, editor.state.doc.content.size - 1),
        editor.state.doc.content.size,
      );
      handleInlineImageFiles(images, insertPos);
      return;
    }
    pendingImageFilesRef.current = [
      ...(pendingImageFilesRef.current ?? []),
      ...images,
    ];
    activateRichEditor({ focus: true });
  };

  const dispatchFacadePaste = (event: ClipboardEvent) => {
    handleFacadePasteRef.current(event);
  };

  // Attach a native paste listener directly to the `<textarea>` facade so even
  // a clipboard paste landing across the exact frame the facade swaps to TipTap
  // (when React's delegated `#root` listener no longer sees the detached node)
  // still routes into the inline image upload pipeline.
  const bindFacadeRef = (node: HTMLTextAreaElement | null) => {
    facadeRef.current = node;
    if (!node) return;
    facadePasteCleanupRef.current?.();
    node.addEventListener("paste", dispatchFacadePaste);
    facadePasteCleanupRef.current = () => {
      node.removeEventListener("paste", dispatchFacadePaste);
    };
  };

  useEffect(() => {
    return () => {
      facadePasteCleanupRef.current?.();
      facadePasteCleanupRef.current = null;
    };
  }, []);

  // Resolve the loaded component synchronously once ready so swapping from
  // the `<textarea>` facade to TipTap commits in one frame with no Suspense
  // fallback unmount gap (which would drop rapid paste events).
  const LoadedRichEditor = editorReady ? getLoadedRichComposerEditor() : null;

  return (
    <form
      className="paper group relative flex w-full flex-col rounded-[var(--tone-radius-lg)] border border-tone-border bg-tone-card shadow-[var(--tone-shadow-xs)] motion-safe:animate-rise motion-safe:transition-[border-color,box-shadow,background-color] motion-safe:duration-200 focus-within:border-tone-border-strong focus-within:shadow-[var(--tone-shadow-card)] data-[dragging=true]:border-tone-accent-border data-[dragging=true]:bg-tone-accent-soft data-[dragging=true]:shadow-[var(--tone-shadow-card)]"
      data-compact={isCompact ? "true" : undefined}
      data-dragging={isDraggingFiles ? "true" : undefined}
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget)) return;
        // Focus moving somewhere real means the author left on purpose.
        if (event.relatedTarget) {
          refocusAfterSendRef.current = false;
          handoffFocusRef.current = false;
        }
        if (
          (isPendingRef.current || handoffFocusRef.current) &&
          !event.relatedTarget
        ) {
          return;
        }
        setIsComposerFocused(false);
      }}
      onFocus={() => setIsComposerFocused(true)}
      onPointerEnter={() => {
        if (!editorReady && !isRichComposerLoaded()) {
          void loadRichComposerEditor().catch(() => undefined);
        }
      }}
      onPaste={(event) => {
        const clipboardFiles = event.clipboardData?.files ?? [];
        if (!event.defaultPrevented && !editorRef.current) {
          const images = extractImageFiles(clipboardFiles);
          if (images.length > 0) {
            event.preventDefault();
            pendingImageFilesRef.current = [
              ...(pendingImageFilesRef.current ?? []),
              ...images,
            ];
            activateRichEditor({ focus: true });
            return;
          }
        }
        const nonImages = extractNonImageFiles(clipboardFiles);
        if (nonImages.length === 0) return;
        event.preventDefault();
        appendDraftFiles(nonImages);
      }}
      onDragEnter={(event) => {
        if (!hasFileTransfer(event.dataTransfer)) return;
        dragDepthRef.current += 1;
        setIsDraggingFiles(true);
      }}
      onDragOver={(event) => {
        if (!hasFileTransfer(event.dataTransfer)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={(event) => {
        if (!hasFileTransfer(event.dataTransfer)) return;
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setIsDraggingFiles(false);
      }}
      onDrop={(event) => {
        dragDepthRef.current = 0;
        setIsDraggingFiles(false);
        const allFiles = Array.from(event.dataTransfer?.files ?? []);
        if (allFiles.length === 0) return;
        // RichComposerEditor claims dropped images inside the editable body;
        // non-image files (or anything dropped onto the toolbar/tray) land as
        // draft attachments instead of navigating the browser away.
        const filesToAttach = event.defaultPrevented
          ? extractNonImageFiles(allFiles)
          : allFiles;
        event.preventDefault();
        appendDraftFiles(filesToAttach);
      }}
      ref={formRef}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {LoadedRichEditor ? (
        <LoadedRichEditor
          ariaLabel={t("composer.ariaLabel")}
          autoFocus={handoffFocusRef.current}
          content={draft.content}
          disabled={isPending}
          editorRef={editorRef}
          onContentChange={updateContent}
          onEditorReady={handleRichEditorReady}
          onImageFiles={handleInlineImageFiles}
          onTagTokenChange={tags ? setActiveTagToken : undefined}
          onWikiLinkTokenChange={setActiveWikiToken}
          onMentionTokenChange={
            showVisibility ? setActiveMentionToken : undefined
          }
          onSuggestionKeyDown={handleSuggestionKeyDown}
          onTransaction={syncActiveFormats}
          formatMenu="note"
          onSubmitRequest={() => {
            if (!isUploadingImages && !voiceActive) void submit();
          }}
          placeholder={t("composer.placeholder")}
        />
      ) : (
        <textarea
          aria-label={t("composer.ariaLabel")}
          className="composer-editor-content w-full resize-none bg-transparent text-tone-ink placeholder:text-muted-foreground"
          disabled={isPending}
          id="flaremo-composer-input"
          placeholder={t("composer.placeholder")}
          ref={bindFacadeRef}
          rows={1}
          value={draft.content}
          onChange={(event) => {
            updateContent(event.target.value);
            activateRichEditor({ focus: true });
          }}
          onCompositionEnd={() => {
            isComposingFacadeRef.current = false;
            if (chunkResolvedWhileComposingRef.current) {
              chunkResolvedWhileComposingRef.current = false;
              setEditorReady(true);
            }
          }}
          onCompositionStart={() => {
            isComposingFacadeRef.current = true;
          }}
          onDrop={(event) => {
            const images = extractImageFiles(event.dataTransfer?.files ?? []);
            if (images.length === 0) return;
            event.preventDefault();
            pendingImageFilesRef.current = [
              ...(pendingImageFilesRef.current ?? []),
              ...images,
            ];
            activateRichEditor({ focus: true });
          }}
          onFocus={() => {
            activateRichEditor({ focus: true });
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (
              event.key === "Enter" &&
              (event.metaKey || event.ctrlKey) &&
              !event.altKey
            ) {
              event.preventDefault();
              if (!isUploadingImages && !voiceActive) void submit();
            }
          }}
        />
      )}
      {voiceActive && (
        <VoiceCaptureBar
          capture={capture}
          now={now}
          onCancel={() => captureController.reset()}
          onStop={() => void captureController.stop()}
        />
      )}
      <ComposerTagSuggestions
        visible={showTagSuggestions}
        suggestions={tagSuggestions}
        activeIndex={suggestionIndex}
        anchor={suggestionAnchor}
        onAccept={acceptTagSuggestion}
        onHighlight={setSuggestionIndex}
      />
      <ComposerMentionSuggestions
        visible={showMentionSuggestions}
        suggestions={mentionSuggestions}
        activeIndex={suggestionIndex}
        anchor={suggestionAnchor}
        onAccept={acceptMentionSuggestion}
        onHighlight={setSuggestionIndex}
      />
      <ComposerWikiSuggestions
        visible={showWikiSuggestions}
        suggestions={wikiSuggestions}
        activeIndex={suggestionIndex}
        anchor={suggestionAnchor}
        onAccept={acceptWikiSuggestion}
        onHighlight={setSuggestionIndex}
      />
      <ComposerFileChips
        files={draft.files}
        isPending={isPending}
        onRemoveFile={(file) =>
          commitDraft({
            files: draftRef.current.files.filter((item) => item !== file),
          })
        }
      />
      {draft.schedule && (
        <ComposerScheduleChip
          disabled={isPending}
          schedule={draft.schedule}
          taskCount={scheduledTaskTitles(draft.content).length}
          onClear={() => commitDraft({ schedule: undefined })}
        />
      )}
      <div className="flex h-11 items-center justify-between gap-2 rounded-b-[var(--tone-radius-lg)] border-t border-tone-border-subtle px-2.5 motion-safe:transition-colors group-data-[compact=true]:border-transparent">
        <ComposerToolbar
          activeFormats={activeFormats}
          isPending={isPending}
          voiceActive={voiceActive}
          captureAvailable={captureAvailable}
          withEditor={withEditor}
          onAddFiles={appendDraftFiles}
          schedule={draft.schedule}
          onScheduleChange={(schedule) => commitDraft({ schedule })}
          onStartVoice={() => void captureController.start()}
          onExpand={() => {
            setFullscreenMounted(true);
            setIsFullscreenOpen(true);
          }}
        />
        <ComposerVisibilityMenu
          showVisibility={showVisibility}
          visibility={draft.visibility}
          isPending={isPending}
          isUploadingImages={isUploadingImages}
          canSubmit={canSubmit}
          voiceActive={voiceActive}
          onVisibilityChange={(visibility) => {
            commitDraft({ visibility });
            onVisibilityChange?.(visibility);
          }}
        />
      </div>
      {fullscreenMounted && (
        <Suspense fallback={null}>
          <ComposerFocusCanvas
            open={isFullscreenOpen}
            onOpenChange={setIsFullscreenOpen}
            draft={draft}
            isPending={isPending}
            showVisibility={showVisibility}
            tags={tags}
            captureAvailable={captureAvailable}
            voice={{ capture, captureController, voiceActive, now }}
            onDraftChange={onDraftChange}
            onSubmitMemo={onSubmit}
            onVisibilityChange={onVisibilityChange}
          />
        </Suspense>
      )}
    </form>
  );
}
