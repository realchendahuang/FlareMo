import { useQueries } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useContext,
  useMemo,
  useRef,
} from "react";
import { listTasksForSourceMemos, type Task } from "@/api";
import { queryKeys } from "@/lib/query-keys";
import { useAllTasks } from "@/lib/task-views";

/**
 * Per-page task badge cache.
 *
 * The old badge subscribed every card to the all-tasks query, which pages
 * through up to 2 000 rows to answer "does this one memo have a task?". The
 * provider fetches tasks for exactly the memos on screen, in page-sized chunks
 * (well under the API's 100-id cap), and exposes a referentially stable map so
 * unrelated MemoList renders never cascade through every card.
 */
const MemoTaskContext = createContext<Map<string, Task[]> | null>(null);

/** Matches the timeline PAGE_SIZE so loading page 2 never mutates chunk 0's key. */
const BADGE_CHUNK = 30;
const OPTIMISTIC_PREFIX = "optimistic-";
const EMPTY_TASKS: Task[] = [];

export function MemoTaskProvider({
  memoIds,
  enabled = true,
  children,
}: {
  memoIds: readonly string[];
  enabled?: boolean;
  children: ReactNode;
}) {
  // Preserve timeline order while deduplicating and dropping unsaved optimistic
  // ids (which can never have persisted server tasks and would otherwise burst
  // bogus badge queries on create). Sorting happens inside each page-sized
  // chunk so appending page 2 keeps chunk 0's cache key intact.
  const chunks = useMemo(() => {
    const seen = new Set<string>();
    const persisted: string[] = [];
    for (const id of memoIds) {
      if (!id || id.startsWith(OPTIMISTIC_PREFIX) || seen.has(id)) continue;
      seen.add(id);
      persisted.push(id);
    }
    const groups: string[][] = [];
    for (let offset = 0; offset < persisted.length; offset += BADGE_CHUNK) {
      groups.push(persisted.slice(offset, offset + BADGE_CHUNK).toSorted());
    }
    return groups;
  }, [memoIds]);

  const queries = useQueries({
    queries: chunks.map((chunk) => ({
      queryKey: queryKeys.tasks.badges(chunk),
      queryFn: () => listTasksForSourceMemos(chunk),
      enabled: enabled && chunk.length > 0,
      staleTime: 30_000,
    })),
  });

  // `useQueries()` returns a fresh array reference on every render; rebuild
  // the context Map only when an underlying query's `.data` reference changes.
  const prevDataRef = useRef<Array<unknown>>([]);
  const prevMapRef = useRef<Map<string, Task[]>>(new Map());
  const currentData = queries.map((query) => query.data);
  const dataChanged =
    currentData.length !== prevDataRef.current.length ||
    currentData.some((data, index) => data !== prevDataRef.current[index]);

  if (dataChanged) {
    const map = new Map<string, Task[]>();
    for (const query of queries) {
      for (const task of query.data?.tasks ?? []) {
        if (!task.source_memo_id) continue;
        const list = map.get(task.source_memo_id) ?? [];
        list.push(task);
        map.set(task.source_memo_id, list);
      }
    }
    prevDataRef.current = currentData;
    prevMapRef.current = map;
  }

  return (
    <MemoTaskContext.Provider value={prevMapRef.current}>
      {children}
    </MemoTaskContext.Provider>
  );
}

/** The tasks a memo was scheduled into. */
export function useMemoTasks(memoName: string, enabled = true): Task[] {
  const fromPage = useContext(MemoTaskContext);
  // Standalone cards (detail page without a provider, tests) still work. The
  // page path keeps this query disabled, so the timeline never loads every
  // task just to render badges.
  const all = useAllTasks({ enabled: enabled && fromPage === null });
  return useMemo(() => {
    if (fromPage) return fromPage.get(memoName) ?? EMPTY_TASKS;
    return (all.data?.tasks ?? []).filter(
      (task) => task.source_memo_id === memoName,
    );
  }, [all.data, fromPage, memoName]);
}
