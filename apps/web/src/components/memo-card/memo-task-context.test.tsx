// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoTaskProvider, useMemoTasks } from "./memo-task-context";

const { listTasksForSourceMemos } = vi.hoisted(() => ({
  listTasksForSourceMemos: vi.fn(),
}));

vi.mock("@/api", () => ({
  listTasksForSourceMemos,
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Array<{
  root: ReturnType<typeof createRoot>;
  container: HTMLDivElement;
}> = [];

function mount(element: React.ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  roots.push({ root, container });
  act(() => {
    root.render(element);
  });
  return {
    rerender: (next: React.ReactNode) => {
      act(() => {
        root.render(next);
      });
    },
  };
}

async function flushPromises() {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
}

describe("MemoTaskProvider", () => {
  beforeEach(() => {
    listTasksForSourceMemos.mockReset();
    listTasksForSourceMemos.mockResolvedValue({ tasks: [] });
  });

  afterEach(() => {
    for (const { root, container } of roots.splice(0)) {
      act(() => root.unmount());
      container.remove();
    }
  });

  it("filters out optimistic memo ids before querying tasks", async () => {
    const queryClient = makeQueryClient();
    mount(
      <QueryClientProvider client={queryClient}>
        <MemoTaskProvider
          memoIds={["optimistic-123-abc", "memos/a", "memos/b"]}
        >
          <div />
        </MemoTaskProvider>
      </QueryClientProvider>,
    );

    await flushPromises();
    expect(listTasksForSourceMemos).toHaveBeenCalledTimes(1);
    expect(listTasksForSourceMemos).toHaveBeenCalledWith([
      "memos/a",
      "memos/b",
    ]);
  });

  it("keeps page-1 chunk cache key intact when page 2 appends 30 more memos", async () => {
    const queryClient = makeQueryClient();
    const page1 = Array.from({ length: 30 }, (_, i) => `memos/p1-${i}`);
    const page2 = Array.from({ length: 30 }, (_, i) => `memos/p2-${i}`);

    const { rerender } = mount(
      <QueryClientProvider client={queryClient}>
        <MemoTaskProvider memoIds={page1}>
          <div />
        </MemoTaskProvider>
      </QueryClientProvider>,
    );

    await flushPromises();
    expect(listTasksForSourceMemos).toHaveBeenCalledTimes(1);

    rerender(
      <QueryClientProvider client={queryClient}>
        <MemoTaskProvider memoIds={[...page1, ...page2]}>
          <div />
        </MemoTaskProvider>
      </QueryClientProvider>,
    );

    await flushPromises();
    expect(listTasksForSourceMemos).toHaveBeenCalledTimes(2);
    // Only page 2 was fetched; chunk 0 stayed a cache hit.
    expect(listTasksForSourceMemos).toHaveBeenLastCalledWith(page2.toSorted());
  });

  it("keeps context reference stable across unrelated parent re-renders", async () => {
    const queryClient = makeQueryClient();
    const seenRefs: unknown[] = [];

    function Probe() {
      const tasks = useMemoTasks("memos/a");
      seenRefs.push(tasks);
      return null;
    }

    const ids = ["memos/a"];
    const { rerender } = mount(
      <QueryClientProvider client={queryClient}>
        <MemoTaskProvider memoIds={ids}>
          <Probe />
        </MemoTaskProvider>
      </QueryClientProvider>,
    );

    await flushPromises();
    expect(listTasksForSourceMemos).toHaveBeenCalledTimes(1);
    const settledRef = seenRefs.at(-1);

    rerender(
      <QueryClientProvider client={queryClient}>
        <MemoTaskProvider memoIds={ids}>
          <Probe />
        </MemoTaskProvider>
      </QueryClientProvider>,
    );

    expect(seenRefs.at(-1)).toBe(settledRef);
  });
});
