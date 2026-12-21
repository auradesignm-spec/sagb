interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();
const STORAGE_PREFIX = 'sagb_qcache_v1:';

/**
 * Lightweight TTL cache (memory + optional localStorage persistence)
 * used for low-churn catalogs such as custom stickers and department metadata.
 */
export function getCached<T>(key: string, opts?: { persist?: boolean }): T | null {
  const now = Date.now();
  const mem = memoryCache.get(key) as CacheEntry<T> | undefined;
  if (mem) {
    if (mem.expiresAt > now) {
      return mem.value;
    }
    memoryCache.delete(key);
  }

  if (opts?.persist && typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as CacheEntry<T>;
      if (parsed && typeof parsed.expiresAt === 'number' && parsed.expiresAt > now) {
        memoryCache.set(key, parsed);
        return parsed.value;
      }
      window.localStorage.removeItem(STORAGE_PREFIX + key);
    } catch {
      // Ignore storage parsing or quota errors
    }
  }
  return null;
}

export function setCached<T>(
  key: string,
  value: T,
  ttlMs: number,
  opts?: { persist?: boolean }
): void {
  const entry: CacheEntry<T> = {
    value,
    expiresAt: Date.now() + Math.max(1000, ttlMs),
  };
  memoryCache.set(key, entry);

  if (opts?.persist && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(entry));
    } catch {
      // Ignore storage quota errors
    }
  }
}

export function invalidateCache(key: string): void {
  memoryCache.delete(key);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(STORAGE_PREFIX + key);
    } catch {
      // Ignore storage errors
    }
  }
}

export function clearAllQueryCache(): void {
  memoryCache.clear();
  if (typeof window !== 'undefined') {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith(STORAGE_PREFIX)) toRemove.push(k);
      }
      for (const k of toRemove) window.localStorage.removeItem(k);
    } catch {
      // Ignore storage errors
    }
  }
}
