export interface HistoryRecord {
  id: string;
  toolId: string;
  timestamp: number;
  fileNames: string[];
  status: 'completed' | 'failed' | 'cancelled';
}

const DB_NAME = 'ohmyfiles-history';
const STORE_NAME = 'jobs';

export async function initHistoryDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = (e: any) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = (e: any) => resolve(e.target.result);
    req.onerror = () => reject(req.error);
  });
}

export async function addHistory(record: HistoryRecord) {
  const settings = localStorage.getItem('ohmyfiles-enable-history');
  if (settings !== 'true') return;
  
  try {
    const db = await initHistoryDB();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch (e) {
    console.error('Failed to save history', e);
  }
}

export async function getHistory(): Promise<HistoryRecord[]> {
  try {
    const db = await initHistoryDB();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const records = await new Promise<HistoryRecord[]>((resolve, reject) => {
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return records.sort((a, b) => b.timestamp - a.timestamp);
  } catch (e) {
    console.error('Failed to get history', e);
    return [];
  }
}

export async function clearHistory() {
  try {
    const db = await initHistoryDB();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch (e) {
    console.error('Failed to clear history', e);
  }
}
