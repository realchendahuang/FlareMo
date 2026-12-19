import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CircleAlertIcon, MessageCircleIcon, Trash2Icon } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  createMemoComment,
  listMemoComments,
  listMentionableUsers,
  type Memo,
  trashMemo,
  updateMemo,
} from "@/api";
import { SendButton } from "@/components/composer/send-button";
import { LazyMemoContent } from "@/components/lazy-memo-content";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/i18n";
import { errorMessage } from "@/lib/error";
import { formatMemoRelativeTime, formatMemoTime } from "@/lib/memo";
import {
  extractActiveMentionToken,
  filterMentionSuggestions,
  type MentionCandidate,
} from "@/lib/mention-autocomplete";
import { queryKeys } from "@/lib/query-keys";
import { cn, stripResourceName } from "@/lib/utils";

export const memoCommentsQueryKey = (memoId: string) =>
  ["memo-comments", memoId] as const;

/** A timeline card shows the latest few; the full thread lives on the memo. */
const INLINE_LIMIT = 5;

/**
 * Unsent drafts, by memo id. The virtualized timeline unmounts cards that
 * scroll away; keeping the draft here means a half-written reply is still
 * there when the card comes back.
 */
const drafts = new Map<string, string>();

function CommentRow({
  comment,
  locale,
  isDeleting,
  onDelete,
}: {
  comment: Memo;
  locale: string;
  isDeleting?: boolean;
  onDelete?: () => void;
}) {
  const { t } = useI18n();
  const name = comment.creator_name || comment.creator;
  return (
    <li className="group/comment flex gap-2.5 py-2.5">
      <Avatar className="mt-0.5 shrink-0" name={name} size="sm" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex h-5 items-center gap-1.5 text-xs text-tone-ink-muted">
          <span className="truncate font-medium text-tone-ink">{name}</span>
          <span aria-hidden="true">·</span>
          <time
            className="tone-tabular shrink-0"
            dateTime={comment.create_time}
            title={formatMemoTime(comment.create_time, locale)}
          >
            {formatMemoRelativeTime(comment.create_time, locale)}
          </time>
          {onDelete && (
            <Button
              aria-label={t("comments.delete")}
              className="relative ms-auto opacity-0 group-hover/comment:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 [@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-2.5"
              disabled={isDeleting}
              size="icon-xs"
              type="button"
              variant="ghost"
              onClick={onDelete}
            >
              {isDeleting ? <Spinner className="size-3" /> : <Trash2Icon />}
            </Button>
          )}
        </div>
        <LazyMemoContent
          className="text-sm leading-relaxed"
          content={comment.content}
        />
      </div>
    </li>
  );
}

/**
 * The reply box: grows with its text, Enter sends and Shift+Enter breaks
 * the line (an IME composition is left alone). With `mentions` on, typing
 * "@" offers the team's members, the same people the server will notify.
 */
function CommentComposer({
  autoFocus,
  memoId,
  mentions,
  onSubmitted,
}: {
  autoFocus?: boolean;
  memoId: string;
  mentions: boolean;
  onSubmitted: () => void;
}) {
  const { t } = useI18n();
  const [draft, setDraftState] = useState(() => drafts.get(memoId) ?? "");
  const [caret, setCaret] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const setDraft = (value: string) => {
    setDraftState(value);
    if (value) drafts.set(memoId, value);
    else drafts.delete(memoId);
  };

  useEffect(() => {
    if (autoFocus) textareaRef.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  const token = mentions ? extractActiveMentionToken(draft, caret) : null;
  const tokenKey = token ? `${token.start}:${token.token}` : null;
  const peopleQuery = useQuery({
    queryKey: queryKeys.mentionableUsers,
    queryFn: () => listMentionableUsers(),
    enabled: Boolean(token),
    staleTime: 60_000,
  });
  const people: MentionCandidate[] = peopleQuery.data?.members ?? [];
  const suggestions =
    token && tokenKey !== dismissed
      ? filterMentionSuggestions(people, token.token)
      : [];
  const showSuggestions = suggestions.length > 0;
  const highlighted = Math.min(activeIndex, suggestions.length - 1);

  const createMutation = useMutation({
    mutationFn: (content: string) => createMemoComment(memoId, { content }),
    onSuccess: () => {
      setDraft("");
      onSubmitted();
    },
    onError: (error) =>
      toast.error(errorMessage(error, t("comments.createFailed"))),
  });

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    const content = draft.trim();
    if (!content || createMutation.isPending) return;
    createMutation.mutate(content);
  };

  const accept = (person: MentionCandidate) => {
    if (!token) return;
    const before = draft.slice(0, token.start);
    const after = draft.slice(caret);
    const insert = `@${person.username} `;
    const next = `${before}${insert}${after}`;
    const nextCaret = before.length + insert.length;
    setDraft(next);
    setCaret(nextCaret);
    setActiveIndex(0);
    requestAnimationFrame(() => {
      const element = textareaRef.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(nextCaret, nextCaret);
    });
  };

  return (
    <form onSubmit={submit}>
      <div className="flex items-end gap-2 rounded-[var(--tone-radius-lg)] border border-[var(--tone-border-control)] bg-tone-input py-1 ps-3 pe-1 shadow-[var(--tone-input-trough)] motion-safe:transition-[border-color,box-shadow] focus-within:border-tone-ink focus-within:shadow-[var(--tone-shadow-focus)]">
        <Textarea
          aria-autocomplete={mentions ? "list" : undefined}
          aria-label={t("comments.placeholder")}
          className="tone-input-focus max-h-40 min-h-8 flex-1 resize-none border-0 bg-transparent px-0 py-1.5 text-base leading-5 shadow-none hover:border-transparent focus-visible:border-transparent focus-visible:shadow-none md:text-sm"
          disabled={createMutation.isPending}
          placeholder={
            mentions
              ? t("comments.placeholderMentions")
              : t("comments.placeholder")
          }
          ref={textareaRef}
          rows={1}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            setCaret(event.target.selectionStart ?? event.target.value.length);
            setActiveIndex(0);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (showSuggestions) {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                const step = event.key === "ArrowDown" ? 1 : -1;
                setActiveIndex(
                  (highlighted + step + suggestions.length) %
                    suggestions.length,
                );
                return;
              }
              if (event.key === "Enter" || event.key === "Tab") {
                event.preventDefault();
                const person = suggestions[highlighted];
                if (person) accept(person);
                return;
              }
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                setDismissed(tokenKey);
                return;
              }
            }
            if (event.key === "Escape") {
              event.stopPropagation();
              textareaRef.current?.blur();
              return;
            }
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              submit();
            }
          }}
          onSelect={(event) =>
            setCaret(event.currentTarget.selectionStart ?? 0)
          }
        />
        <SendButton
          canSubmit={Boolean(draft.trim())}
          isPending={createMutation.isPending}
        />
      </div>
      {/* In the flow, not floating: a timeline card is paint-contained
          (`content-visibility: auto`), so an overlay would be clipped. */}
      {showSuggestions && (
        <div
          aria-label={t("comments.mentionList")}
          className="tone-scrollbar mt-1 max-h-56 overflow-y-auto rounded-[var(--tone-radius-md)] border border-tone-border bg-tone-popover p-1 shadow-[var(--tone-shadow-card)] motion-safe:animate-rise"
          role="listbox"
        >
          {suggestions.map((person, index) => (
            <div
              aria-selected={index === highlighted}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-[var(--tone-radius-sm)] px-2 py-1.5 text-sm text-tone-ink-secondary",
                index === highlighted && "bg-tone-hover text-tone-ink",
              )}
              key={person.username}
              role="option"
              tabIndex={-1}
              onMouseDown={(event) => {
                event.preventDefault();
                accept(person);
              }}
              onMouseMove={() => setActiveIndex(index)}
            >
              <Avatar name={person.displayName} size="xs" />
              <span className="truncate text-tone-ink">
                {person.displayName}
              </span>
              <span className="truncate text-xs text-tone-ink-muted">
                @{person.username}
              </span>
            </div>
          ))}
        </div>
      )}
    </form>
  );
}

/**
 * The thread under a memo, the way a post carries its replies: oldest
 * first. On a personal memo the only commenter is the author, which makes
 * it an annotation: a later thought attached to the earlier one instead of
 * a new, disconnected note.
 *
 * `page` is the memo detail's full thread; `inline` opens inside a timeline
 * card, keeps the latest few and links to the rest.
 */
export function MemoComments({
  memoId,
  canComment,
  mentions = false,
  variant = "page",
  autoFocus = false,
}: {
  /** Bare memo id (the `/memo/$memoId` route param). */
  memoId: string;
  canComment: boolean;
  /** Offer "@name" completion: only where the memo reaches a team. */
  mentions?: boolean;
  variant?: "page" | "inline";
  autoFocus?: boolean;
}) {
  const { t, locale } = useI18n();
  const queryClient = useQueryClient();
  const commentsQuery = useQuery({
    queryKey: memoCommentsQueryKey(memoId),
    queryFn: () => listMemoComments(memoId),
  });
  const refresh = () => {
    void queryClient.invalidateQueries({
      queryKey: memoCommentsQueryKey(memoId),
    });
    // The card's comment count rides the timeline list.
    void queryClient.invalidateQueries({ queryKey: queryKeys.memos.all });
  };
  const restoreCommentMutation = useMutation({
    mutationFn: (commentId: string) =>
      updateMemo(commentId, { status: "normal" }),
    onSuccess: () => {
      toast.success(t("toast.restored"));
      refresh();
    },
    onError: (error) =>
      toast.error(errorMessage(error, t("toast.requestFailed"))),
  });
  const deleteMutation = useMutation({
    mutationFn: (comment: Memo) =>
      trashMemo(stripResourceName(comment.name, "memos")),
    onSuccess: (_data, comment) => {
      const commentId = stripResourceName(comment.name, "memos");
      toast.success(t("comments.deleted"), {
        action: {
          label: t("common.undo"),
          onClick: () => restoreCommentMutation.mutate(commentId),
        },
      });
      refresh();
    },
    onError: (error) =>
      toast.error(errorMessage(error, t("comments.deleteFailed"))),
  });

  const commentsData = commentsQuery.data?.comments;
  const inline = variant === "inline";
  const shown = useMemo(() => {
    const list = commentsData ?? [];
    return inline ? list.slice(-INLINE_LIMIT) : list;
  }, [commentsData, inline]);
  const comments = commentsData ?? [];
  const hidden = comments.length - shown.length;

  // Arriving through "#comments" (a card's comment count, a notification)
  // lands on the thread once it has loaded, not on the top of the memo.
  const sectionRef = useRef<HTMLElement | null>(null);
  const scrolledRef = useRef(false);
  useEffect(() => {
    if (inline || scrolledRef.current || !commentsQuery.data) return;
    if (window.location.hash !== "#comments") return;
    scrolledRef.current = true;
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    sectionRef.current?.scrollIntoView({
      block: "start",
      behavior: reducedMotion ? "auto" : "smooth",
    });
  }, [commentsQuery.data, inline]);

  return (
    <section
      aria-label={t("comments.title")}
      className={cn(
        "flex flex-col border-t border-tone-border",
        inline ? "mt-1 gap-1 pt-1" : "gap-2 pt-4",
      )}
      id={inline ? undefined : "comments"}
      ref={sectionRef}
    >
      {!inline && (
        <h2 className="flex items-center gap-1.5 text-sm font-medium text-tone-ink">
          <MessageCircleIcon className="size-4 text-tone-ink-muted" />
          {t("comments.title")}
          {comments.length > 0 && (
            <span className="tone-tabular text-tone-ink-muted">
              {comments.length}
            </span>
          )}
        </h2>
      )}
      {commentsQuery.isLoading && (
        <div className="flex gap-2.5 py-2.5">
          <Skeleton className="size-6 rounded-[var(--tone-radius-pill)]" />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        </div>
      )}
      {commentsQuery.isError && !commentsQuery.data && (
        <div
          className="flex items-center justify-between gap-2 rounded-[var(--tone-radius-md)] bg-tone-subtle px-3 py-2 text-[13px] text-tone-ink-muted"
          role="alert"
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <CircleAlertIcon className="size-3.5 shrink-0 text-[var(--tone-danger-ink)]" />
            <span className="truncate">
              {errorMessage(commentsQuery.error, t("toast.requestFailed"))}
            </span>
          </span>
          <Button
            disabled={commentsQuery.isFetching}
            loading={commentsQuery.isFetching}
            size="xs"
            type="button"
            variant="outline"
            onClick={() => void commentsQuery.refetch()}
          >
            {t("common.retry")}
          </Button>
        </div>
      )}
      {hidden > 0 && (
        <Link
          className="tone-focus w-fit rounded-[var(--tone-radius-sm)] py-1.5 text-xs text-tone-ink-muted hover:text-tone-ink"
          hash="comments"
          params={{ memoId }}
          to="/memo/$memoId"
        >
          {t("comments.viewAll", { count: comments.length })}
        </Link>
      )}
      {shown.length > 0 && (
        <ul className="flex flex-col">
          {shown.map((comment) => (
            <CommentRow
              comment={comment}
              isDeleting={
                deleteMutation.isPending &&
                deleteMutation.variables?.name === comment.name
              }
              key={comment.name}
              locale={locale}
              onDelete={
                comment.can_manage
                  ? () => deleteMutation.mutate(comment)
                  : undefined
              }
            />
          ))}
        </ul>
      )}
      {commentsQuery.data && comments.length === 0 && !canComment && (
        <p className="py-2 text-sm text-tone-ink-muted">
          {t("comments.empty")}
        </p>
      )}
      {canComment && (
        <div className={inline ? "pt-1 pb-0.5" : "pt-1"}>
          <CommentComposer
            autoFocus={autoFocus}
            memoId={memoId}
            mentions={mentions}
            onSubmitted={refresh}
          />
        </div>
      )}
    </section>
  );
}
