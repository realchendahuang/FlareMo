import type { FlareMoDb } from "@flaremo/db";
import { getBranding } from "@flaremo/domain/branding";
import type { getPluginSettings } from "@flaremo/domain/plugins";

/**
 * Instance-level settings that every anonymous request reads.
 *
 * `getBranding` costs two D1 round trips (owner row + setting row) and
 * `getPluginSettings` the same, yet both answer identically for every request
 * in the isolate: the public branding endpoint, the SSR share/article pages,
 * and — worst of all — every single plugin asset file. A plugin card can make
 * twenty of those requests in one page load.
 *
 * Entries live per D1 instance (same WeakMap keying as identity-cache so a
 * test harness with two databases never shares a value), deduplicate concurrent
 * cold-isolate loads via an in-flight promise map, and track a per-db
 * generation counter so an invalidation while a read is in flight never caches
 * stale data.
 */
const SETTINGS_CACHE_TTL_MS = 30_000;

type Entry<T> = { value: T; expiresAt: number };
type CacheState<T> = {
  entry?: Entry<T>;
  inflight?: Promise<T>;
  generation: number;
};

function getState<T>(
  cache: WeakMap<FlareMoDb, CacheState<T>>,
  db: FlareMoDb,
): CacheState<T> {
  let state = cache.get(db);
  if (!state) {
    state = { generation: 0 };
    cache.set(db, state);
  }
  return state;
}

function readThrough<T>(
  cache: WeakMap<FlareMoDb, CacheState<T>>,
  db: FlareMoDb,
  load: () => Promise<T>,
): Promise<T> {
  const now = Date.now();
  const state = getState(cache, db);
  if (state.entry && state.entry.expiresAt > now) {
    return Promise.resolve(state.entry.value);
  }
  if (state.inflight) return state.inflight;
  const gen = state.generation;
  const pending = load()
    .then((value) => {
      if (state.generation === gen) {
        state.entry = { value, expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS };
      }
      return value;
    })
    .finally(() => {
      if (state.inflight === pending) {
        state.inflight = undefined;
      }
    });
  state.inflight = pending;
  return pending;
}

function invalidate<T>(
  cache: WeakMap<FlareMoDb, CacheState<T>>,
  db: FlareMoDb,
): void {
  const state = cache.get(db);
  if (!state) return;
  state.generation += 1;
  state.entry = undefined;
  state.inflight = undefined;
}

const brandingCache = new WeakMap<
  FlareMoDb,
  CacheState<Awaited<ReturnType<typeof getBranding>>>
>();

export function getBrandingCached(
  db: FlareMoDb,
): ReturnType<typeof getBranding> {
  return readThrough(brandingCache, db, () => getBranding(db));
}

export function invalidateBrandingCache(db: FlareMoDb): void {
  invalidate(brandingCache, db);
}

const pluginSettingsCache = new WeakMap<
  FlareMoDb,
  CacheState<Awaited<ReturnType<typeof getPluginSettings>>>
>();

export function getPluginSettingsCached(
  db: FlareMoDb,
): ReturnType<typeof getPluginSettings> {
  return readThrough(pluginSettingsCache, db, async () => {
    const { getPluginSettings: loadPluginSettings } =
      await import("@flaremo/domain/plugins");
    return loadPluginSettings(db);
  });
}

export function invalidatePluginSettingsCache(db: FlareMoDb): void {
  invalidate(pluginSettingsCache, db);
}
