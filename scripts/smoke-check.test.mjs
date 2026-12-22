import assert from "node:assert/strict";
import test from "node:test";
import {
  checkOrigin,
  isServiceable,
  publicOriginFromConfig,
} from "./smoke-check.mjs";

test("reads FLAREMO_PUBLIC_URL from the wrangler config", () => {
  const origin = publicOriginFromConfig(
    '{"vars": {"FLAREMO_PUBLIC_URL": "https://notes.example.com"}}',
    "wrangler.jsonc",
  );
  assert.equal(origin, "https://notes.example.com");
});

test("rejects configs without a public URL", () => {
  assert.throws(
    () => publicOriginFromConfig('{"vars": {}}', "wrangler.jsonc"),
    /FLAREMO_PUBLIC_URL/,
  );
});

test("treats only HTTP 200 as healthy and rejects 4xx/5xx", () => {
  assert.equal(isServiceable(200), true);
  assert.equal(isServiceable(401), false);
  assert.equal(isServiceable(404), false);
  assert.equal(isServiceable(503), false);
});

test("checkOrigin retries transient failures and verifies /, /openapi.json, and /api/app/instance", async () => {
  let attempts = 0;
  const result = await checkOrigin("https://smoke.example.com", {
    attempts: 2,
    delayMs: 1,
    expectedVersion: "0.33.0",
    fetchImpl: async (url) => {
      if (url.endsWith("/") && attempts === 0) {
        attempts += 1;
        throw new Error("socket hang up");
      }
      if (url.endsWith("/")) return { status: 200 };
      if (url.endsWith("/openapi.json")) {
        return {
          status: 200,
          json: async () => ({ info: { version: "0.33.0" } }),
        };
      }
      if (url.endsWith("/api/app/instance")) {
        return {
          status: 200,
          json: async () => ({ version: "0.33.0" }),
        };
      }
      throw new Error(`unexpected URL ${JSON.stringify(url)}`);
    },
  });
  assert.deepEqual(result, { homeStatus: 200, version: "0.33.0" });
});

test("checkOrigin rejects version mismatch between /openapi.json and /api/app/instance", async () => {
  await assert.rejects(
    () =>
      checkOrigin("https://smoke-mismatch.example.com", {
        attempts: 1,
        delayMs: 1,
        fetchImpl: async (url) => {
          if (url.endsWith("/")) return { status: 200 };
          if (url.endsWith("/openapi.json")) {
            return {
              status: 200,
              json: async () => ({ info: { version: "0.33.0" } }),
            };
          }
          return {
            status: 200,
            json: async () => ({ version: "0.32.1" }),
          };
        },
      }),
    /version mismatch/,
  );
});

test("checkOrigin throws after exhausting attempts", async () => {
  await assert.rejects(
    () =>
      checkOrigin("https://smoke-down.example.com", {
        attempts: 2,
        delayMs: 1,
        fetchImpl: async () => ({ status: 503 }),
      }),
    /did not respond/,
  );
});
