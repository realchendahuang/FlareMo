#!/usr/bin/env node

// Verify the freshly deployed Worker actually serves traffic. Reads the
// public origin from wrangler.jsonc and polls it until the server responds,
// so a silent publish failure fails the deploy workflow instead of surfacing
// when the user opens /setup.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseJsonc, printParseErrorCode } from "jsonc-parser";

const ATTEMPTS = 12;
const RETRY_DELAY_MS = 5000;
const REQUEST_TIMEOUT_MS = 10000;
const SMOKE_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

export function publicOriginFromConfig(source, configPath) {
  const parseErrors = [];
  const config = parseJsonc(source, parseErrors, { allowTrailingComma: true });
  if (parseErrors.length > 0) {
    throw new Error(
      `Cannot parse ${configPath}: ${parseErrors
        .map((error) => printParseErrorCode(error.error))
        .join(", ")}`,
    );
  }
  const origin = config?.vars?.FLAREMO_PUBLIC_URL;
  if (!origin || typeof origin !== "string") {
    throw new Error(
      `${configPath} has no vars.FLAREMO_PUBLIC_URL to smoke check.`,
    );
  }
  return origin.replace(/\/$/, "");
}

export function isServiceable(status) {
  return status === 200;
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1])
) {
  await main().catch((error) => {
    console.error(
      error instanceof Error ? error.message : "Smoke check failed.",
    );
    process.exit(1);
  });
}

async function main() {
  const configPath = resolve("wrangler.jsonc");
  const origin = publicOriginFromConfig(
    readFileSync(configPath, "utf8"),
    configPath,
  );
  const expectedVersion = process.env.FLAREMO_EXPECTED_VERSION?.trim() || null;
  const result = await checkOrigin(origin, { expectedVersion });
  console.log(
    `Smoke check passed: ${origin} is serving traffic (v${result.version}).`,
  );
}

export async function checkOrigin(
  origin,
  {
    attempts = ATTEMPTS,
    delayMs = RETRY_DELAY_MS,
    expectedVersion = null,
    fetchImpl = fetch,
  } = {},
) {
  const base = origin.replace(/\/$/, "");
  let lastProblem = "no attempts were made";
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const result = await probeInstanceOnce(base, {
        expectedVersion,
        fetchImpl,
      });
      if (attempt > 1) {
        console.log(
          `Recovered on attempt ${attempt}: HTTP ${result.homeStatus}, v${result.version}.`,
        );
      }
      return result;
    } catch (error) {
      lastProblem = error instanceof Error ? error.message : String(error);
    }
    if (attempt < attempts) {
      console.log(
        `Attempt ${attempt}/${attempts} failed (${lastProblem}); retrying in ${Math.round(delayMs / 1000)}s...`,
      );
      await new Promise((resolveDelay) => setTimeout(resolveDelay, delayMs));
    }
  }
  throw new Error(
    `${base} did not respond with a healthy FlareMo deployment after ${attempts} attempts (last: ${lastProblem}). The Worker was published; check DNS for the origin and the Cloudflare dashboard build/deploy logs.`,
  );
}

function smokeRequestInit() {
  return {
    headers: { "user-agent": SMOKE_UA },
    redirect: "follow",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  };
}

async function probeInstanceOnce(base, { expectedVersion, fetchImpl }) {
  const home = await fetchImpl(`${base}/`, smokeRequestInit());
  if (!isServiceable(home.status)) {
    throw new Error(`/ returned HTTP ${home.status}`);
  }

  const openapi = await fetchImpl(`${base}/openapi.json`, smokeRequestInit());
  if (!isServiceable(openapi.status)) {
    throw new Error(`/openapi.json returned HTTP ${openapi.status}`);
  }
  const openapiJson = await openapi.json();
  const openapiVersion =
    typeof openapiJson?.info?.version === "string"
      ? openapiJson.info.version.trim()
      : "";
  if (!openapiVersion) {
    throw new Error("/openapi.json is missing info.version");
  }

  const instance = await fetchImpl(
    `${base}/api/app/instance`,
    smokeRequestInit(),
  );
  if (!isServiceable(instance.status)) {
    throw new Error(`/api/app/instance returned HTTP ${instance.status}`);
  }
  const instanceJson = await instance.json();
  const instanceVersion =
    typeof instanceJson?.version === "string"
      ? instanceJson.version.trim()
      : "";
  if (!instanceVersion) {
    throw new Error("/api/app/instance is missing version");
  }
  if (instanceVersion !== openapiVersion) {
    throw new Error(
      `version mismatch between /openapi.json (${openapiVersion}) and /api/app/instance (${instanceVersion})`,
    );
  }
  if (expectedVersion && openapiVersion !== expectedVersion) {
    throw new Error(
      `expected version ${expectedVersion}, got ${openapiVersion}`,
    );
  }

  return {
    homeStatus: home.status,
    version: openapiVersion,
  };
}
