import type { FlareMoDb } from "@flaremo/db";
import { getAuthUserById } from "@flaremo/domain/auth";
import { getFlaremoUserById } from "@flaremo/domain/users";

/**
 * Auth-identity rows (Better Auth users, email/username) and FlareMo user
 * rows (name, display) change rarely, and several request handlers re-read
 * the same row within a request — e.g. a Connect session resolves viewer and
 * creator identity repeatedly across RPCs. Cache both per D1 instance for a
 * short TTL with in-flight deduplication and a bounded size cap. Authorization-
 * critical rows (the viewer's FlareMo user for membership checks) stay on live
 * reads so member removal keeps failing fast.
 */
const AUTH_IDENTITY_CACHE_TTL_MS = 30_000;
const MAX_IDENTITY_CACHE_ENTRIES = 256;

type IdentityEntry<T> = { value: T; expiresAt: number };
type IdentityBucket<T> = {
  entries: Map<string, IdentityEntry<T>>;
  inflight: Map<string, Promise<T>>;
  generations: Map<string, number>;
};

function getBucket<T>(
  cache: WeakMap<FlareMoDb, IdentityBucket<T>>,
  db: FlareMoDb,
): IdentityBucket<T> {
  let bucket = cache.get(db);
  if (!bucket) {
    bucket = {
      entries: new Map(),
      inflight: new Map(),
      generations: new Map(),
    };
    cache.set(db, bucket);
  }
  return bucket;
}

function cachedLookup<T>(
  cache: WeakMap<FlareMoDb, IdentityBucket<T>>,
  key: string,
  db: FlareMoDb,
  load: () => Promise<T>,
): Promise<T> {
  const now = Date.now();
  const bucket = getBucket(cache, db);
  const cached = bucket.entries.get(key);
  if (cached && cached.expiresAt > now) return Promise.resolve(cached.value);
  const existing = bucket.inflight.get(key);
  if (existing) return existing;
  const gen = bucket.generations.get(key) ?? 0;
  const pending = load()
    .then((value) => {
      if ((bucket.generations.get(key) ?? 0) === gen) {
        if (
          !bucket.entries.has(key) &&
          bucket.entries.size >= MAX_IDENTITY_CACHE_ENTRIES
        ) {
          const oldestKey = bucket.entries.keys().next().value;
          if (oldestKey !== undefined) bucket.entries.delete(oldestKey);
        }
        bucket.entries.set(key, {
          value,
          expiresAt: Date.now() + AUTH_IDENTITY_CACHE_TTL_MS,
        });
      }
      return value;
    })
    .finally(() => {
      if (bucket.inflight.get(key) === pending) {
        bucket.inflight.delete(key);
      }
    });
  bucket.inflight.set(key, pending);
  return pending;
}

function invalidateKey<T>(
  cache: WeakMap<FlareMoDb, IdentityBucket<T>>,
  db: FlareMoDb,
  key: string,
): void {
  const bucket = cache.get(db);
  if (!bucket) return;
  bucket.generations.set(key, (bucket.generations.get(key) ?? 0) + 1);
  bucket.entries.delete(key);
  bucket.inflight.delete(key);
}

const authUserCache = new WeakMap<
  FlareMoDb,
  IdentityBucket<Awaited<ReturnType<typeof getAuthUserById>>>
>();

export function getAuthUserCached(
  db: FlareMoDb,
  authUserId: string,
): ReturnType<typeof getAuthUserById> {
  return cachedLookup(authUserCache, authUserId, db, () =>
    getAuthUserById(db, authUserId),
  );
}

export function invalidateAuthUserCache(
  db: FlareMoDb,
  authUserId: string,
): void {
  invalidateKey(authUserCache, db, authUserId);
}

const flaremoUserCache = new WeakMap<
  FlareMoDb,
  IdentityBucket<Awaited<ReturnType<typeof getFlaremoUserById>>>
>();

export function getFlaremoUserCached(
  db: FlareMoDb,
  userId: string,
): ReturnType<typeof getFlaremoUserById> {
  return cachedLookup(flaremoUserCache, userId, db, () =>
    getFlaremoUserById(db, userId),
  );
}

export function invalidateFlaremoUserCache(
  db: FlareMoDb,
  userId: string,
): void {
  invalidateKey(flaremoUserCache, db, userId);
}
