// Persistent IndexedDB + L1 Memory Cache for instant back-navigation and smooth Fire TV performance

interface CacheRecord<T> {
  key: string;
  value: T;
  expiresAt: number;
}

const DB_NAME = 'cinestream_fast_cache_v1';
const STORE_NAME = 'kv_store';
const MAX_L1_ENTRIES = 120;

const l1Cache = new Map<string, CacheRecord<unknown>>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase | null>(resolve => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function setL1<T>(key: string, value: T, expiresAt: number): void {
  if (l1Cache.size >= MAX_L1_ENTRIES) {
    const oldestKey = l1Cache.keys().next().value;
    if (oldestKey) l1Cache.delete(oldestKey);
  }
  l1Cache.set(key, { key, value, expiresAt });
}

export async function readFastCache<T>(key: string): Promise<T | null> {
  const now = Date.now();
  const mem = l1Cache.get(key) as CacheRecord<T> | undefined;
  if (mem) {
    if (mem.expiresAt > now) {
      return mem.value;
    }
    l1Cache.delete(key);
  }

  const db = await openCacheDb();
  if (!db) return null;

  return new Promise<T | null>(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const rec = req.result as CacheRecord<T> | undefined;
        if (rec && rec.expiresAt > now) {
          setL1(key, rec.value, rec.expiresAt);
          resolve(rec.value);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writeFastCache<T>(
  key: string,
  value: T,
  ttlMs: number = 15 * 60 * 1000
): Promise<void> {
  const expiresAt = Date.now() + ttlMs;
  setL1(key, value, expiresAt);

  const db = await openCacheDb();
  if (!db) return;

  await new Promise<void>(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put({ key, value, expiresAt } satisfies CacheRecord<T>);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function clearMemoryCache(): void {
  l1Cache.clear();
}
