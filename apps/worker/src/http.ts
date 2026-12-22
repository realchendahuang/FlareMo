import { DomainError } from "@flaremo/domain/errors";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { HonoBindings } from "./context";
import { controlledErrorStatus } from "./memos-compat/errors";

export function jsonError(c: Context<HonoBindings>, error: unknown) {
  if (error instanceof DomainError) {
    return c.json(
      { error: { message: error.message } },
      toContentfulStatus(error.status),
    );
  }

  // Framework errors that carry their own 4xx — Better Auth's APIError is the
  // main source — are client mistakes with a caller-facing message, and
  // flattening them into "Internal server error" hid real causes like a
  // duplicate email. Only 4xx and only a non-empty message qualify; anything
  // else keeps the generic body so driver and internal detail cannot leak.
  const controlledStatus = controlledErrorStatus(error);
  if (controlledStatus !== null) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) {
      return c.json(
        { error: { message } },
        toContentfulStatus(controlledStatus),
      );
    }
  }

  console.error(
    JSON.stringify({
      level: "error",
      message: "Unhandled request error",
      error: serializeError(error),
    }),
  );
  return c.json({ error: { message: "Internal server error" } }, 500);
}

/**
 * Schedule background work on `ExecutionContext.waitUntil` when running inside
 * a Worker runtime, degrading gracefully in direct `app.fetch` tests where
 * `c.executionCtx` throws. Always attaches a `.catch` so rejected background
 * tasks never surface as unhandled rejections.
 */
export function waitUntilSafe(
  c: Context<HonoBindings>,
  promise: Promise<unknown>,
): void {
  const safe = promise.catch(() => undefined);
  try {
    c.executionCtx.waitUntil(safe);
  } catch {
    void safe;
  }
}

function normalizeEtagValue(value: string): string {
  return value.trim().replace(/^W\//, "");
}

/**
 * RFC 9110 weak ETag comparison against an `If-None-Match` header value
 * (supports `*`, comma-separated lists, and `W/` weak prefixes).
 */
export function etagMatches(
  ifNoneMatch: string | null | undefined,
  etag: string,
): boolean {
  if (!ifNoneMatch) return false;
  const trimmed = ifNoneMatch.trim();
  if (trimmed === "*") return true;
  const target = normalizeEtagValue(etag);
  return trimmed
    .split(",")
    .some((candidate) => normalizeEtagValue(candidate) === target);
}

/**
 * Fast, deterministic ASCII-safe weak ETag from arbitrary state strings
 * (double 32-bit FNV-1a → 16 hex chars, safe for HTTP headers even when inputs
 * contain non-ASCII product names or Unicode slugs).
 */
export function weakEtagFromParts(parts: readonly string[]): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (const part of parts) {
    for (let i = 0; i < part.length; i += 1) {
      const code = part.charCodeAt(i);
      h1 = Math.imul(h1 ^ code, 0x01000193);
      h2 = Math.imul(h2 ^ (code + i), 0x85ebca6b);
    }
    h1 = Math.imul(h1 ^ 0x1f, 0x01000193);
    h2 = Math.imul(h2 ^ 0x1f, 0x85ebca6b);
  }
  return `W/"${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}"`;
}

function toContentfulStatus(status: number): ContentfulStatusCode {
  if (status >= 200 && status < 300) {
    return 400;
  }
  if (status === 101 || status === 204 || status === 205 || status === 304) {
    return 500;
  }
  if (status >= 100 && status <= 599) {
    return status as ContentfulStatusCode;
  }
  return 500;
}

function serializeError(error: unknown) {
  if (error instanceof Error) {
    return { name: error.name, message: error.message, stack: error.stack };
  }
  return { value: String(error) };
}
