const DB_NAME = 'sagb_local_assets_v1';
const STORE_NAME = 'branding';
const LOGO_KEY = 'custom_logo';

interface StoredLocalLogo {
  blob: Blob;
  mimeType: string;
  updatedAt: number;
}

function openAssetsDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadLocalBrandingLogo(): Promise<StoredLocalLogo | null> {
  const db = await openAssetsDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(LOGO_KEY);
      req.onsuccess = () => {
        const val = req.result as Partial<StoredLocalLogo> | undefined;
        if (val && val.blob instanceof Blob && typeof val.mimeType === 'string') {
          resolve({
            blob: val.blob,
            mimeType: val.mimeType,
            updatedAt: typeof val.updatedAt === 'number' ? val.updatedAt : Date.now(),
          });
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function saveLocalBrandingLogo(
  bytes: Uint8Array,
  mimeType: string
): Promise<boolean> {
  const db = await openAssetsDb();
  if (!db) return false;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const record: StoredLocalLogo = {
    blob: new Blob([copy], { type: mimeType }),
    mimeType,
    updatedAt: Date.now(),
  };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record, LOGO_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function clearLocalBrandingLogo(): Promise<void> {
  const db = await openAssetsDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(LOGO_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export function isSameOriginBlobUrl(url: string): boolean {
  if (!url || typeof window === 'undefined') return false;
  return url.startsWith(`blob:${window.location.origin}/`);
}
