// Passes files from one page to the next (home drop, "Continue with", OS file launch).
// Files are kept in this browser's IndexedDB only, for a few minutes, and removed when taken.

const DB_NAME = 'ohmyfiles-handoff';
const STORE = 'handoff';
const KEY = 'pending';
const MAX_AGE_MS = 10 * 60 * 1000;
export const HANDOFF_PARAM = 'handoff';

interface HandoffRecord {
  createdAt: number;
  files: File[];
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open local storage.'));
  });
}

async function transact<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request ? request.result : undefined);
      tx.onerror = () => reject(tx.error ?? new Error('Local storage failed.'));
      tx.onabort = () => reject(tx.error ?? new Error('Local storage was aborted.'));
    });
  } finally {
    db.close();
  }
}

/** Copies the files into local storage so the next page can pick them up. */
export async function stashFiles(files: File[]): Promise<void> {
  // Re-wrap so blobs backed by temporary job storage are copied, not referenced.
  const copies = files.map(file => new File([file], file.name, { type: file.type, lastModified: file.lastModified }));
  const record: HandoffRecord = { createdAt: Date.now(), files: copies };
  await transact('readwrite', store => store.put(record, KEY));
}

/** Returns the pending files once and removes them. Stale hand-offs are discarded. */
export async function takeFiles(): Promise<File[]> {
  const record = await transact<HandoffRecord | undefined>('readonly', store => store.get(KEY));
  await clearHandoff();
  if (!record || Date.now() - record.createdAt > MAX_AGE_MS) return [];
  return record.files;
}

export async function clearHandoff(): Promise<void> {
  await transact('readwrite', store => store.delete(KEY));
}

/** True when the current URL asks for a hand-off, and removes the flag from the address bar. */
export function consumeHandoffFlag(): boolean {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(HANDOFF_PARAM)) return false;
  url.searchParams.delete(HANDOFF_PARAM);
  history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  return true;
}

export function handoffUrl(path: string): string {
  return `${path}?${HANDOFF_PARAM}=1`;
}
