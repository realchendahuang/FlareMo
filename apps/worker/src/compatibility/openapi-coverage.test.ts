import { createOpenApiDocument } from "@flaremo/contracts/openapi";
import { createCurrentOpenApiDocument } from "@flaremo/contracts/openapi-current";
import { describe, expect, it } from "vitest";
import { createFlareMoApp, loadV1Api } from "../index";

/**
 * `/api/v1` is served by two doc families: the current wire document and the
 * legacy one behind `X-FlareMo-Wire: legacy`. A client generated from either
 * must never hit an undocumented endpoint, and a documented endpoint must
 * never be a route that no longer exists.
 *
 * This test reads Hono's own route table instead of a hand-maintained list,
 * so adding a route without documenting it (or deleting a route without
 * dropping its doc entry) fails here rather than in an SDK.
 */

/** Parameter names differ between Hono (`:memo`) and OpenAPI (`{memo}`). */
function normalizePath(path: string) {
  return path.replace(/\{[^}]+\}/g, "{}").replace(/:[A-Za-z0-9_]+/g, "{}");
}

async function routedEndpoints() {
  const endpoints = new Set<string>();
  for (const route of createFlareMoApp().routes) {
    // "ALL" is Hono's catch-all marker, not a documented verb.
    if (route.method === "ALL") continue;
    endpoints.add(`${route.method} ${normalizePath(route.path)}`);
  }
  // `/api/v1` is lazily mounted behind a wildcard proxy in production; load
  // the real sub-app so every concrete /api/v1 route is still verified here.
  const v1 = await loadV1Api();
  for (const route of v1.routes) {
    if (route.method === "ALL") continue;
    const fullPath = route.path === "/" ? "/api/v1" : `/api/v1${route.path}`;
    endpoints.add(`${route.method} ${normalizePath(fullPath)}`);
  }
  return endpoints;
}

function documentedEndpoints() {
  const endpoints = new Set<string>();
  for (const document of [
    createCurrentOpenApiDocument(),
    createOpenApiDocument(),
  ] as Array<{ paths?: Record<string, Record<string, unknown>> }>) {
    for (const [path, operations] of Object.entries(document.paths ?? {})) {
      for (const method of Object.keys(operations)) {
        endpoints.add(`${method.toUpperCase()} ${normalizePath(path)}`);
      }
    }
  }
  return endpoints;
}

describe("OpenAPI documents", () => {
  it("documents every routed /api/v1 endpoint", async () => {
    const documented = documentedEndpoints();
    const undocumented = [...(await routedEndpoints())]
      .filter((endpoint) => endpoint.includes("/api/v1"))
      .filter((endpoint) => !documented.has(endpoint))
      .toSorted();

    expect(undocumented).toEqual([]);
  });

  it("routes every documented /api/v1 endpoint", async () => {
    const routed = await routedEndpoints();
    const stale = [...documentedEndpoints()]
      .filter((endpoint) => endpoint.includes("/api/v1"))
      .filter((endpoint) => !routed.has(endpoint))
      .toSorted();

    expect(stale).toEqual([]);
  });

  it("keeps operationIds unique across both documents", () => {
    const seen = new Map<string, string>();
    const duplicates: string[] = [];
    for (const document of [
      createCurrentOpenApiDocument(),
      createOpenApiDocument(),
    ] as Array<{
      paths?: Record<string, Record<string, { operationId?: string }>>;
    }>) {
      for (const [path, operations] of Object.entries(document.paths ?? {})) {
        for (const operation of Object.values(operations)) {
          const id = operation?.operationId;
          if (!id) continue;
          const previous = seen.get(id);
          if (previous && previous !== path)
            duplicates.push(`${id}: ${previous} vs ${path}`);
          else seen.set(id, path);
        }
      }
    }
    expect(duplicates).toEqual([]);
  });
});
