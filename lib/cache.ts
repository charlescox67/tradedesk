/**
 * In-memory TTL cache (per serverless instance). Vercel's Fluid Compute reuses
 * instances across requests, so this meaningfully cuts repeat lookups (webhook
 * org resolution, geocoding). It is NOT shared across instances and resets on
 * cold start — fine for the read-mostly lookups it's used for.
 */

const store = new Map<string, { value: unknown; expiresAt: number }>();
const MAX_ENTRIES = 2000;

export async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.value as T;

  const value = await load();
  if (store.size >= MAX_ENTRIES) {
    // Cheap pressure valve: drop the oldest half rather than tracking LRU.
    const keys = Array.from(store.keys()).slice(0, MAX_ENTRIES / 2);
    keys.forEach((k) => store.delete(k));
  }
  store.set(key, { value, expiresAt: Date.now() + ttlMs });
  return value;
}

export function cacheDelete(prefix: string): void {
  for (const key of Array.from(store.keys())) {
    if (key.startsWith(prefix)) store.delete(key);
  }
}
