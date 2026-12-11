// =============================================================================
// CACHE PERSISTENTE EM INDEXEDDB (SOBREVIVE A F5 E REABERTURA DO NAVEGADOR)
// Acelera consultas de grandes volumes sincronizados da Planilha Google (GAS).
// =============================================================================

const CACHE_DB_NAME = 'sgrh_pmrc_sheets_cache_v2';
const CACHE_STORE_NAME = 'snapshots';

export interface LocalCacheSnapshot<T> {
  key: string;
  version: string;
  savedAt: number;
  data: T;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function abrirCacheDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(CACHE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(CACHE_STORE_NAME)) {
          db.createObjectStore(CACHE_STORE_NAME, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

export async function lerCacheLocal<T>(key: string): Promise<LocalCacheSnapshot<T> | null> {
  const db = await abrirCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CACHE_STORE_NAME, 'readonly');
      const req = tx.objectStore(CACHE_STORE_NAME).get(key);
      req.onsuccess = () => {
        resolve((req.result as LocalCacheSnapshot<T> | undefined) ?? null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function salvarCacheLocal<T>(
  key: string,
  data: T,
  version = 'v1'
): Promise<void> {
  const db = await abrirCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(CACHE_STORE_NAME, 'readwrite');
      const record: LocalCacheSnapshot<T> = {
        key,
        version,
        savedAt: Date.now(),
        data,
      };
      tx.objectStore(CACHE_STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function removerCacheLocalPorPrefixo(...prefixes: string[]): Promise<void> {
  const db = await abrirCacheDb();
  if (!db || prefixes.length === 0) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(CACHE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(CACHE_STORE_NAME);
      const keysReq = store.getAllKeys();
      keysReq.onsuccess = () => {
        const allKeys = (keysReq.result as string[]) || [];
        for (const k of allKeys) {
          if (prefixes.some((p) => k === p || k.startsWith(`${p}:`))) {
            store.delete(k);
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function limparTodoCacheLocal(): Promise<void> {
  const db = await abrirCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(CACHE_STORE_NAME, 'readwrite');
      tx.objectStore(CACHE_STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
