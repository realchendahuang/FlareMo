import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { Editor } from "@tiptap/react";
import {
  ArrowLeftIcon,
  BoldIcon,
  CodeIcon,
  ExternalLinkIcon,
  EyeIcon,
  Heading2Icon,
  Heading3Icon,
  ItalicIcon,
  ListIcon,
  ListOrderedIcon,
  ListTodoIcon,
  MinusIcon,
  MoreHorizontalIcon,
  PencilIcon,
  QuoteIcon,
  StrikethroughIcon,
  TableIcon,
  Trash2Icon,
} from "lucide-react";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  restoreArticle,
  type Article,
  deleteArticle,
  getArticle,
  updateArticle,
  uploadAttachment,
} from "@/api";
import { ArticleEditor, extractImageFiles } from "@/components/article-editor";
import { ArticlePublishDialog } from "@/components/article-publish-dialog";
import { ArticleShikiBody } from "@/components/article-shiki-body";
import { QueryErrorState } from "@/components/query-error-state";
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
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/i18n";
import { queryKeys } from "@/lib/query-keys";
import { uploadAndInsertImages } from "@/lib/rich-editor-upload";
import { cn } from "@/lib/utils";

const AUTOSAVE_DEBOUNCE_MS = 2000;

type SaveState = "idle" | "dirty" | "saving" | "saved";

/**
 * The article editor surface. One article is one draft row: the list page's
 * create action allocates it up front (uploads bind articleId immediately, so
 * inline images survive the orphan GC), and every keystroke lands in a
 * 2s-debounced PATCH that also flushes on unmount / beforeunload.
 */
/**
 * Two bodies are the same article when they differ only in trailing blank
 * lines: TipTap re-serializes markdown on load (a list gains a closing blank
 * line), and saving that would bump updated_at on every open.
 */
function sameArticleBody(a: string, b: string) {
  return a.trimEnd() === b.trimEnd();
}

/** Characters of prose, the way Chinese writing is counted: markup and
 * whitespace do not count. */
function countArticleChars(markdown: string) {
  return markdown
    .replace(/```[\s\S]*?```/g, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~|\-[\]]/g, "")
    .replace(/\s+/g, "").length;
}

export function ArticleEditorPage({ articleId }: { articleId: string }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const articleQuery = useQuery({
    queryKey: queryKeys.articles.detail(articleId),
    queryFn: () => getArticle(articleId),
    retry: false,
  });

  const article = articleQuery.data?.article;
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [previewMode, setPreviewMode] = useState(false);
  const [activeTools, setActiveTools] = useState<Partial<ArticleActiveTools>>(
    {},
  );
  // Runs on every transaction; keep the old object when nothing changed so
  // a caret move does not re-render the page.
  const syncActiveTools = (editor: Editor) => {
    const next = readArticleActiveTools(editor);
    setActiveTools((prev) =>
      ARTICLE_TOOL_STATES.every((key) => prev[key] === next[key]) ? prev : next,
    );
  };
  const [publishOpen, setPublishOpen] = useState(false);
  const [isPreparingPublish, setIsPreparingPublish] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [savedArticle, setSavedArticle] = useState<Article | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [isUploadingImages, setIsUploadingImages] = useState(false);
  const [headerScrolled, setHeaderScrolled] = useState(false);

  const editorRef = useRef<Editor | null>(null);
  const titleRef = useRef("");
  const contentRef = useRef("");
  const seededRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Autosaves are chained instead of fired in parallel: two PATCHes in flight
  // can return out of order and let the older body overwrite the newer one.
  const saveChainRef = useRef<Promise<unknown>>(Promise.resolve());
  const inFlightPayloadRef = useRef<{ title: string; content: string } | null>(
    null,
  );
  const savedArticleRef = useRef<Article | null>(null);
  savedArticleRef.current = savedArticle;
  const latestRef = useRef({ title: "", content: "" });

  useEffect(() => {
    if (!article || seededRef.current) return;
    seededRef.current = true;
    titleRef.current = article.title;
    contentRef.current = article.content;
    savedArticleRef.current = article;
    setTitle(article.title);
    setContent(article.content);
    setSavedArticle(article);
    latestRef.current = { title: article.title, content: article.content };
    setSaveState("saved");
  }, [article]);

  const saveMutation = useMutation({
    mutationFn: (patch: { title?: string; content?: string }) =>
      updateArticle(articleId, patch),
    onSuccess: ({ article: updated }) => {
      savedArticleRef.current = updated;
      setSavedArticle(updated);
      // A queued save may still be behind this response; only claim "saved"
      // when the persisted body matches what the editor currently holds.
      const latest = latestRef.current;
      setSaveState(
        updated.title === latest.title &&
          sameArticleBody(updated.content, latest.content)
          ? "saved"
          : "saving",
      );
      queryClient.setQueryData(queryKeys.articles.detail(articleId), {
        article: updated,
      });
    },
    onError: () => {
      toast.error(t("article.autosaveFailed"));
      setSaveState("dirty");
    },
  });
  // useMutation returns a fresh object every render (the spread), so the save
  // call goes through a ref: flushSave must keep a stable identity, or the
  // unmount effect below would re-run — and flush — on every keystroke,
  // defeating the debounce. mutateAsync itself is the observer's bound method
  // and is stable.
  const saveRef = useRef(saveMutation.mutateAsync);
  saveRef.current = saveMutation.mutateAsync;

  const flushSave = useCallback(() => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const next = {
      title: titleRef.current,
      content: contentRef.current,
    };
    latestRef.current = next;
    const current = savedArticleRef.current;
    if (
      !current ||
      (next.title === current.title &&
        sameArticleBody(next.content, current.content))
    ) {
      // Nothing to persist. TipTap normalizes markdown on mount and the
      // resulting onUpdate schedules a save whose round-trip is a no-op;
      // leaving the indicator on "dirty" would show 未保存 forever for an
      // article that is fully saved.
      if (current && !inFlightPayloadRef.current) {
        setSaveState((state) => (state === "dirty" ? "saved" : state));
      }
      return;
    }
    const inFlight = inFlightPayloadRef.current;
    if (
      inFlight &&
      inFlight.title === next.title &&
      sameArticleBody(inFlight.content, next.content)
    ) {
      return;
    }
    setSaveState("saving");
    inFlightPayloadRef.current = next;
    saveChainRef.current = saveChainRef.current
      .catch(() => undefined)
      .then(() => saveRef.current({ title: next.title, content: next.content }))
      .catch(() => undefined)
      .finally(() => {
        if (inFlightPayloadRef.current === next) {
          inFlightPayloadRef.current = null;
        }
      });
  }, []);

  /**
   * Flushes any unsaved title/body edits and waits for the PATCH chain to
   * settle before opening the publish modal, preventing a race where publishing
   * within the 2s autosave window hits an empty server draft with 400.
   */
  const handleOpenPublish = useCallback(async () => {
    if (isPreparingPublish || isUploadingImages) return;
    setIsPreparingPublish(true);
    try {
      flushSave();
      await saveChainRef.current;
      const persisted = savedArticleRef.current;
      if (
        !persisted ||
        persisted.title !== titleRef.current ||
        !sameArticleBody(persisted.content, contentRef.current)
      ) {
        return;
      }
      setPublishOpen(true);
    } finally {
      setIsPreparingPublish(false);
    }
  }, [flushSave, isPreparingPublish, isUploadingImages]);

  const scheduleSave = useCallback(() => {
    setSaveState("dirty");
    latestRef.current = {
      title: titleRef.current,
      content: contentRef.current,
    };
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(flushSave, AUTOSAVE_DEBOUNCE_MS);
  }, [flushSave]);

  const keepaliveFlush = useCallback(() => {
    const next = latestRef.current;
    const current = savedArticleRef.current;
    if (
      !current ||
      (next.title === current.title &&
        sameArticleBody(next.content, current.content))
    ) {
      return;
    }
    void fetch(`/api/app/articles/${encodeURIComponent(articleId)}`, {
      body: JSON.stringify({ title: next.title, content: next.content }),
      headers: { "content-type": "application/json" },
      keepalive: true,
      method: "PATCH",
    });
  }, [articleId]);

  // Flush pending edits when leaving the editor or closing the tab; also
  // handle ⌘S / Ctrl+S so muscle-memory saves flush immediately instead of
  // opening the browser's "Save Webpage" dialog, Esc exits preview, and track
  // scroll for the sticky header hairline.
  useEffect(() => {
    const onScroll = () => {
      const scrolled = window.scrollY > 4;
      setHeaderScrolled((prev) => (prev === scrolled ? prev : scrolled));
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === "Escape" && previewMode) {
        setPreviewMode(false);
        return;
      }
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === "s"
      ) {
        event.preventDefault();
        flushSave();
      }
    };
    window.addEventListener("beforeunload", keepaliveFlush);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("beforeunload", keepaliveFlush);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("keydown", onKeyDown);
      flushSave();
    };
  }, [flushSave, keepaliveFlush, previewMode]);

  const deleteMutation = useMutation({
    mutationFn: () => deleteArticle(articleId),
    onSuccess: () => {
      toast.success(t("article.deleted"), {
        action: {
          label: t("common.undo"),
          onClick: () => {
            void restoreArticle(articleId).then(() => {
              toast.success(t("article.restored"));
              void queryClient.invalidateQueries({
                queryKey: queryKeys.articles.all,
              });
            });
          },
        },
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.articles.all });
      void navigate({ to: "/articles" });
    },
    onError: () => toast.error(t("article.deleteFailed")),
  });

  const enqueueInlineUploads = (files: File[], position: number) => {
    const images = extractImageFiles(files);
    if (images.length === 0) return;
    setIsUploadingImages(true);
    void uploadAndInsertImages({
      editorRef,
      files: images,
      onError: () => toast.error(t("article.imageUploadFailed")),
      position,
      upload: (file) => uploadAttachment({ file, article: articleId }),
    }).finally(() => setIsUploadingImages(false));
  };

  // Loading and error share the loaded editor's container so the page does
  // not jump sideways once the article arrives.
  const containerClass =
    "mx-auto flex min-h-svh w-full max-w-3xl flex-col gap-3 px-4 pb-16";

  if (articleQuery.isLoading) {
    return (
      <div className={containerClass}>
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-[50vh] w-full" />
      </div>
    );
  }

  if (articleQuery.isError || !article) {
    return (
      <div className={containerClass}>
        <header className="flex items-center gap-2">
          <Button
            onClick={() => navigate({ to: "/articles" })}
            size="sm"
            type="button"
            variant="ghost"
          >
            <ArrowLeftIcon
              className="size-4 rtl:rotate-180"
              data-icon="inline-start"
            />
            {t("common.back")}
          </Button>
        </header>
        <QueryErrorState
          isRetrying={articleQuery.isFetching}
          onRetry={() => void articleQuery.refetch()}
        />
      </div>
    );
  }

  const isPublished = article.status === "published";
  const shownArticle = savedArticle ?? article;

  return (
    <div>
      {/* One quiet bar for state and actions, the page itself for writing:
          the title is the article's first line, not a form field. The bar
          stays pinned so save state and publish remain in reach on long
          articles. It spans the full width and carries the body's paper
          grain, so the pinned band reads as the same sheet, not a strip. */}
      <header
        className={cn(
          "sticky top-0 z-[var(--tone-z-header)] border-b bg-tone-bg motion-safe:transition-[border-color,box-shadow] motion-safe:duration-200",
          headerScrolled
            ? "border-tone-border shadow-[var(--tone-shadow-xs)]"
            : "border-transparent",
        )}
      >
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center gap-1 px-4">
          <Button
            aria-label={t("common.back")}
            onClick={() => navigate({ to: "/articles" })}
            size="icon-sm"
            type="button"
            variant="ghost"
          >
            <ArrowLeftIcon className="rtl:rotate-180" />
          </Button>
          <span
            className="tone-tabular min-w-0 flex-1 truncate text-xs text-tone-ink-muted"
            data-article-save-state={saveState}
          >
            {saveState === "saving"
              ? t("article.saving")
              : saveState === "dirty"
                ? t("article.unsaved")
                : t("article.saved")}
            <span className="hidden sm:inline">
              {" · "}
              {t("article.wordCount", { count: countArticleChars(content) })}
            </span>
          </span>
          {isPublished && (
            <Button
              aria-label={t("article.viewPublic")}
              onClick={() =>
                window.open(
                  `/article/${shownArticle.slug}`,
                  "_blank",
                  "noopener,noreferrer",
                )
              }
              size="sm"
              type="button"
              variant="ghost"
            >
              <ExternalLinkIcon data-icon="inline-start" />
              <span className="hidden sm:inline">
                {t("article.viewPublic")}
              </span>
            </Button>
          )}
          <Button
            aria-label={
              previewMode ? t("article.editMode") : t("article.previewAction")
            }
            onClick={() => setPreviewMode((mode) => !mode)}
            size="sm"
            type="button"
            variant="ghost"
          >
            {previewMode ? (
              <PencilIcon data-icon="inline-start" />
            ) : (
              <EyeIcon data-icon="inline-start" />
            )}
            <span className="hidden sm:inline">
              {previewMode ? t("article.editMode") : t("article.previewAction")}
            </span>
          </Button>
          <Button
            disabled={
              isUploadingImages ||
              isPreparingPublish ||
              (!isPublished && !title.trim() && !content.trim())
            }
            loading={isUploadingImages || isPreparingPublish}
            onClick={() => void handleOpenPublish()}
            size="sm"
            type="button"
            variant={isPublished ? "outline" : "default"}
          >
            {isPublished
              ? t("article.unpublishTitle")
              : t("article.publishAction")}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  aria-label={t("common.more")}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <MoreHorizontalIcon />
                </Button>
              }
            />
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                disabled={deleteMutation.isPending}
                variant="destructive"
                onClick={() => {
                  if (isPublished) setConfirmingDelete(true);
                  else deleteMutation.mutate();
                }}
              >
                <Trash2Icon />
                {t("memo.moveToTrash")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      <div className={`${containerClass} pt-3`}>
        {previewMode ? (
          <h1 className="article-paper mt-2 mb-[0.6em] text-[1.85rem] leading-[1.3] font-semibold tracking-[-0.01em] text-tone-ink">
            {title || t("article.untitled")}
          </h1>
        ) : (
          <Textarea
            aria-label={t("article.titleLabel")}
            className="mt-2 min-h-0 resize-none rounded-[var(--tone-radius-sm)] border-0 bg-transparent px-0 py-0 font-heading text-3xl leading-tight font-semibold tracking-tight text-tone-ink shadow-none placeholder:text-tone-ink-faint focus-visible:border-transparent md:text-3xl"
            rows={1}
            onChange={(event) => {
              // The refs — not React state — are what the debounced save reads
              // (state is stale inside the timer closure), so both must update
              // on every keystroke. A title is one line: newlines are dropped.
              const value = event.target.value.replace(/\n/g, " ");
              titleRef.current = value;
              setTitle(value);
              scheduleSave();
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229)
                return;
              if (event.key === "Enter") {
                event.preventDefault();
                editorRef.current?.commands.focus("start");
              }
            }}
            placeholder={t("article.titlePlaceholder")}
            value={title}
          />
        )}

        {previewMode ? (
          // The title line above already reads as the article's heading; the
          // preview renders only the body, aligned with the editing surface.
          <div className="article-paper min-h-svh pt-2 pb-16">
            <ArticleShikiBody content={content} />
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <ArticleToolbar active={activeTools} editorRef={editorRef} />
            <ArticleEditor
              content={content}
              disabled={false}
              editorRef={editorRef}
              onContentChange={(next) => {
                contentRef.current = next;
                setContent(next);
                scheduleSave();
              }}
              onImageFiles={enqueueInlineUploads}
              onTransaction={syncActiveTools}
              placeholder={t("article.contentPlaceholder")}
            />
          </div>
        )}

        <ArticlePublishDialog
          article={shownArticle}
          onOpenChange={setPublishOpen}
          onPublished={(updated) => {
            savedArticleRef.current = updated;
            setSavedArticle(updated);
            queryClient.setQueryData(queryKeys.articles.detail(articleId), {
              article: updated,
            });
            void queryClient.invalidateQueries({
              queryKey: queryKeys.articles.all,
            });
          }}
          onUnpublished={(updated) => {
            savedArticleRef.current = updated;
            setSavedArticle(updated);
            queryClient.setQueryData(queryKeys.articles.detail(articleId), {
              article: updated,
            });
            void queryClient.invalidateQueries({
              queryKey: queryKeys.articles.all,
            });
          }}
          open={publishOpen}
        />
        <AlertDialog open={confirmingDelete} onOpenChange={setConfirmingDelete}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("article.deleteConfirm")}</AlertDialogTitle>
              <AlertDialogDescription>
                {t("article.deleteDescription")}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
              <AlertDialogAction
                disabled={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate()}
                variant="destructive"
              >
                {t("memo.moveToTrash")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}

/** Marks and blocks the toolbar lights up when the caret sits inside them. */
const ARTICLE_TOOL_STATES = [
  "h2",
  "h3",
  "bold",
  "italic",
  "strike",
  "code",
  "bulletList",
  "orderedList",
  "taskList",
  "blockquote",
] as const;
type ArticleToolState = (typeof ARTICLE_TOOL_STATES)[number];
type ArticleActiveTools = Record<ArticleToolState, boolean>;

function readArticleActiveTools(editor: Editor): ArticleActiveTools {
  return {
    h2: editor.isActive("heading", { level: 2 }),
    h3: editor.isActive("heading", { level: 3 }),
    bold: editor.isActive("bold"),
    italic: editor.isActive("italic"),
    strike: editor.isActive("strike"),
    code: editor.isActive("code"),
    bulletList: editor.isActive("bulletList"),
    orderedList: editor.isActive("orderedList"),
    taskList: editor.isActive("taskList"),
    blockquote: editor.isActive("blockquote"),
  };
}

function ArticleToolbar({
  editorRef,
  active,
}: {
  editorRef: React.RefObject<Editor | null>;
  active: Partial<ArticleActiveTools>;
}) {
  const { t } = useI18n();
  const run = (action: (editor: Editor) => void) => () => {
    const editor = editorRef.current;
    if (editor) action(editor);
  };
  const tools: {
    icon: React.ReactNode;
    label: string;
    state?: ArticleToolState;
    run: () => void;
  }[] = [
    {
      icon: <Heading2Icon className="size-4" />,
      label: t("article.toolH2"),
      state: "h2" as ArticleToolState,
      run: run((editor) => {
        editor.chain().focus().toggleHeading({ level: 2 }).run();
      }),
    },
    {
      icon: <Heading3Icon className="size-4" />,
      label: t("article.toolH3"),
      state: "h3" as ArticleToolState,
      run: run((editor) => {
        editor.chain().focus().toggleHeading({ level: 3 }).run();
      }),
    },
    {
      icon: <BoldIcon className="size-4" />,
      label: t("article.toolBold"),
      state: "bold" as ArticleToolState,
      run: run((editor) => {
        editor.chain().focus().toggleBold().run();
      }),
    },
    {
      icon: <ItalicIcon className="size-4" />,
      label: t("article.toolItalic"),
      state: "italic" as ArticleToolState,
      run: run((editor) => {
        editor.chain().focus().toggleItalic().run();
      }),
    },
    {
      icon: <StrikethroughIcon className="size-4" />,
      label: t("article.toolStrike"),
      state: "strike" as ArticleToolState,
      run: run((editor) => {
        editor.chain().focus().toggleStrike().run();
      }),
    },
    {
      icon: <CodeIcon className="size-4" />,
      label: t("article.toolCode"),
      state: "code" as ArticleToolState,
      run: run((editor) => {
        editor.chain().focus().toggleCode().run();
      }),
    },
    {
      icon: <ListIcon className="size-4" />,
      label: t("article.toolBulletList"),
      state: "bulletList" as ArticleToolState,
      run: run((editor) => {
        editor.chain().focus().toggleBulletList().run();
      }),
    },
    {
      icon: <ListOrderedIcon className="size-4" />,
      label: t("article.toolOrderedList"),
      state: "orderedList" as ArticleToolState,
      run: run((editor) => {
        editor.chain().focus().toggleOrderedList().run();
      }),
    },
    {
      icon: <ListTodoIcon className="size-4" />,
      label: t("article.toolTaskList"),
      state: "taskList" as ArticleToolState,
      run: run((editor) => {
        editor.chain().focus().toggleTaskList().run();
      }),
    },
    {
      icon: <QuoteIcon className="size-4" />,
      label: t("article.toolQuote"),
      state: "blockquote" as ArticleToolState,
      run: run((editor) => {
        editor.chain().focus().toggleBlockquote().run();
      }),
    },
    {
      icon: <MinusIcon className="size-4" />,
      label: t("article.toolRule"),
      run: run((editor) => {
        editor.chain().focus().setHorizontalRule().run();
      }),
    },
    {
      icon: <TableIcon className="size-4" />,
      label: t("article.toolTable"),
      run: run((editor) => {
        editor
          .chain()
          .focus()
          .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
          .run();
      }),
    },
  ];
  // Grouped as headings · inline marks · lists · blocks; thin rules between
  // groups keep twelve identical icon buttons scannable.
  const groupEnds = new Set([
    t("article.toolH3"),
    t("article.toolCode"),
    t("article.toolTaskList"),
  ]);
  return (
    // Pinned under the header so formatting stays a glance away on long
    // articles; one scrollable line instead of wrapping into two on phones.
    <div
      aria-label={t("article.toolH2")}
      className="tone-toolbar no-scrollbar sticky top-14 z-[var(--tone-z-sticky)] flex items-center gap-0.5 overflow-x-auto rounded-[var(--tone-radius-md)] border border-tone-border bg-tone-surface p-1 shadow-[var(--tone-shadow-xs)]"
      role="toolbar"
    >
      {tools.map((tool) => (
        <Fragment key={tool.label}>
          <Button
            aria-label={tool.label}
            aria-pressed={tool.state ? Boolean(active[tool.state]) : undefined}
            className="shrink-0 aria-pressed:bg-tone-selected aria-pressed:text-tone-ink"
            // Keep the editor's selection: a toolbar click must not blur it
            // first, or the pressed state flickers off before the toggle.
            onMouseDown={(event) => event.preventDefault()}
            onClick={tool.run}
            size="icon"
            title={tool.label}
            type="button"
            variant="ghost"
          >
            {tool.icon}
          </Button>
          {groupEnds.has(tool.label) && (
            <span
              aria-hidden="true"
              className="mx-1 h-5 w-px shrink-0 bg-tone-border"
            />
          )}
        </Fragment>
      ))}
    </div>
  );
}
