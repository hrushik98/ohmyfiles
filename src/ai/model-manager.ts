/**
 * model-manager.ts — explicit, user-gated local model management.
 *
 * - No auto-download on import. Nothing fetches until ensureDownload() is called.
 * - Catalog entries point at same-origin assets under /engines/ so the app
 *   never pulls models from third-party CDNs by default.
 * - Status combines a localStorage ledger ('ohmyfiles.models') with
 *   best-effort Cache Storage inspection.
 * - Integrity is an expected-size check where the catalog knows sizes.
 */

export interface ModelAsset {
  /** Same-origin path, e.g. "/engines/whisper/tiny/model.onnx". */
  path: string;
  /** Known byte size when published; omitted when the publisher does not fix it. */
  sizeBytes?: number;
  /** SHA-256 hex when published; reserved for future strict verification. */
  sha256?: string;
}

export type ModelRuntime = 'onnx-web' | 'transformers-js' | 'tesseract-js' | 'imgly' | 'ffmpeg-wasm';

export interface ModelEntry {
  id: 'whisper-transcribe' | 'imgly-background' | 'tesseract-ocr' | 'transformers-embeddings' | string;
  version: string;
  license: string;
  /** Human estimate shown in UI before download. */
  downloadSizeMB: number;
  runtime: ModelRuntime;
  tasks: string[];
  assets: ModelAsset[];
  memoryEstimateMB: number;
  description: string;
}

export type ModelState = 'cached' | 'partial' | 'missing' | 'unknown';

export interface ModelStatus {
  id: string;
  version: string;
  state: ModelState;
  cachedAssets: number;
  totalAssets: number;
  downloadedAt: string | null;
  bytes: number | null;
}

export interface CancelToken {
  cancelled: boolean;
}

export interface EnsureDownloadOptions {
  onProgress?: (doneBytes: number, totalBytes: number, assetPath: string) => void;
  signal?: AbortSignal;
  cancelToken?: CancelToken;
}

export interface StorageUsageInfo {
  ledgerBytes: number | null;
  cacheBytes: number | null;
  quotaBytes: number | null;
  detail: string;
}

const LEDGER_KEY = 'ohmyfiles.models';
const CACHE_NAME = 'ohmyfiles-models-v1';

interface LedgerRecord {
  version: string;
  downloadedAt: string;
  bytes: number;
}

type Ledger = Record<string, LedgerRecord>;

export const MODEL_CATALOG: ModelEntry[] = [
  {
    id: 'whisper-transcribe',
    version: 'Xenova/whisper-tiny@2.17.2',
    license: 'Apache-2.0 (model: MIT — see Xenova/whisper-tiny model card)',
    downloadSizeMB: 75,
    runtime: 'transformers-js',
    tasks: ['ai-transcribe', 'audio-to-text'],
    assets: [
      { path: '/engines/models/Xenova/whisper-tiny/onnx/model.onnx', sizeBytes: 75_000_000 },
      { path: '/engines/models/Xenova/whisper-tiny/config.json' },
      { path: '/engines/models/Xenova/whisper-tiny/tokenizer.json' },
      { path: '/engines/ffmpeg/single/ffmpeg-core.js' },
      { path: '/engines/ffmpeg/single/ffmpeg-core.wasm' },
    ],
    memoryEstimateMB: 512,
    description: 'Tiny speech-to-text for local transcription. Lower accuracy than server models; runs fully on-device.',
  },
  {
    id: 'imgly-background',
    version: 'isnet-quint8@1.7.0',
    license: 'Apache-2.0 (@imgly/background-removal + model weights — check upstream license)',
    downloadSizeMB: 40,
    runtime: 'imgly',
    tasks: ['ai-background-remove', 'image-cutout'],
    assets: [
      { path: '/engines/imgly/isnet-quint8.onnx', sizeBytes: 40_000_000 },
      { path: '/engines/imgly/config.json' },
    ],
    memoryEstimateMB: 1024,
    description: 'Portrait/object matting weights for background removal. CPU inference is slow on large images.',
  },
  {
    id: 'tesseract-ocr',
    version: 'tesseract.js-data eng@7.0.0',
    license: 'Apache-2.0 (tesseract.js) + traineddata under Apache-2.0',
    downloadSizeMB: 12,
    runtime: 'tesseract-js',
    tasks: ['ai-ocr', 'image-to-text'],
    assets: [
      { path: '/engines/tesseract/eng.traineddata.gz', sizeBytes: 12_000_000 },
      { path: '/engines/tesseract/tesseract-core.wasm' },
    ],
    memoryEstimateMB: 256,
    description: 'English OCR traineddata + WASM core. Handwriting and low-contrast scans stay unreliable.',
  },
  {
    id: 'transformers-embeddings',
    version: 'Xenova/all-MiniLM-L6-v2@2.17.2',
    license: 'Apache-2.0 (model: Apache-2.0 — see sentence-transformers/all-MiniLM-L6-v2)',
    downloadSizeMB: 23,
    runtime: 'transformers-js',
    tasks: ['ai-embeddings', 'semantic-search'],
    assets: [
      { path: '/engines/models/Xenova/all-MiniLM-L6-v2/onnx/model.onnx', sizeBytes: 23_000_000 },
      { path: '/engines/models/Xenova/all-MiniLM-L6-v2/config.json' },
      { path: '/engines/models/Xenova/all-MiniLM-L6-v2/tokenizer.json' },
    ],
    memoryEstimateMB: 256,
    description: 'Small sentence-embedding model for local semantic search. English-biased; short texts work best.',
  },
];

function readLedger(): Ledger {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(LEDGER_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Ledger;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLedger(next: Ledger): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LEDGER_KEY, JSON.stringify(next));
  } catch {
    // Private mode / quota: status simply degrades to cache-only.
  }
}

function throwIfCancelled(opts?: EnsureDownloadOptions): void {
  if (opts?.cancelToken?.cancelled) throw new Error('Download cancelled.');
  if (opts?.signal?.aborted) throw new Error('Download cancelled.');
}

/** Full catalog copy. Never triggers network access. */
export function getCatalog(): ModelEntry[] {
  return MODEL_CATALOG.map((e) => ({ ...e, assets: e.assets.map((a) => ({ ...a })) }));
}

export function getEntry(id: string): ModelEntry | null {
  return MODEL_CATALOG.find((e) => e.id === id) ?? null;
}

/**
 * Best-effort status: localStorage ledger + Cache Storage match checks.
 * Never throws; unknown environments report 'unknown'.
 */
export async function getStatus(): Promise<ModelStatus[]> {
  const ledger = readLedger();
  const catalog = getCatalog();
  const canInspectCache = typeof caches !== 'undefined';
  let cache: Cache | null = null;
  if (canInspectCache) {
    try {
      cache = await caches.open(CACHE_NAME);
    } catch {
      cache = null;
    }
  }
  const out: ModelStatus[] = [];
  for (const entry of catalog) {
    const record = ledger[entry.id];
    let cached = 0;
    let inspectable = false;
    if (cache) {
      inspectable = true;
      for (const asset of entry.assets) {
        try {
          const hit = await cache.match(asset.path);
          if (hit) cached++;
        } catch {
          inspectable = false;
          break;
        }
      }
    }
    let state: ModelState;
    if (!inspectable && !record) state = 'unknown';
    else if (cached === entry.assets.length) state = 'cached';
    else if (cached > 0 || record) state = cached > 0 && cached < entry.assets.length ? 'partial' : record ? 'cached' : 'missing';
    else state = 'missing';
    out.push({
      id: entry.id,
      version: entry.version,
      state,
      cachedAssets: inspectable ? cached : 0,
      totalAssets: entry.assets.length,
      downloadedAt: record?.downloadedAt ?? null,
      bytes: record?.bytes ?? null,
    });
  }
  return out;
}

/**
 * Explicit download: fetch each asset same-origin and put it in Cache Storage.
 * Reports progress per asset; honors AbortSignal / CancelToken between and
 * during asset fetches. Integrity: when asset.sizeBytes is known, the stored
 * byte length must match within 2% (exact sizes drift across publishes).
 */
export async function ensureDownload(entry: ModelEntry, opts?: EnsureDownloadOptions): Promise<void> {
  throwIfCancelled(opts);
  if (typeof fetch === 'undefined') throw new Error('Fetch is unavailable in this environment.');
  if (typeof caches === 'undefined') throw new Error('Cache Storage is unavailable in this environment.');
  const known = getEntry(entry.id);
  const assets = (known && known.id === entry.id ? known.assets : entry.assets) ?? [];
  if (!assets.length) throw new Error(`No cached assets listed for model "${entry.id}".`);
  const cache = await caches.open(CACHE_NAME);
  const totalEstimate = assets.reduce((n, a) => n + (a.sizeBytes ?? 0), 0) || entry.downloadSizeMB * 1024 * 1024;
  let done = 0;
  for (const asset of assets) {
    throwIfCancelled(opts);
    opts?.onProgress?.(done, totalEstimate, asset.path);
    const res = await fetch(asset.path, { signal: opts?.signal });
    if (!res.ok) throw new Error(`Model fetch failed (${res.status}) for ${asset.path}. Serve it under /engines/ first.`);
    const buf = await res.arrayBuffer();
    throwIfCancelled(opts);
    if (asset.sizeBytes && asset.sizeBytes > 0) {
      const lo = asset.sizeBytes * 0.98;
      const hi = asset.sizeBytes * 1.02;
      if (buf.byteLength < lo || buf.byteLength > hi) {
        throw new Error(
          `Integrity check failed for ${asset.path}: got ${buf.byteLength} bytes, expected ~${asset.sizeBytes}. Refusing to cache a mismatched model file.`,
        );
      }
    }
    await cache.put(
      asset.path,
      new Response(buf, { headers: { 'Content-Type': res.headers.get('Content-Type') ?? 'application/octet-stream' } }),
    );
    done += buf.byteLength;
    opts?.onProgress?.(done, Math.max(totalEstimate, done), asset.path);
  }
  const ledger = readLedger();
  ledger[entry.id] = { version: entry.version, downloadedAt: new Date().toISOString(), bytes: done };
  writeLedger(ledger);
}

/** Remove cached assets + ledger row. Never throws for missing entries. */
export async function deleteModel(id: string): Promise<void> {
  const entry = getEntry(id);
  try {
    if (typeof caches !== 'undefined') {
      const cache = await caches.open(CACHE_NAME);
      if (entry) {
        for (const asset of entry.assets) {
          try {
            await cache.delete(asset.path);
          } catch {
              // keep deleting the rest
            }
        }
      } else {
        // Unknown id: drop the whole model cache namespace is too broad,
        // so only clear the ledger row.
      }
    }
  } catch {
    // Best-effort: ledger cleanup below still runs.
  }
  try {
    const ledger = readLedger();
    delete ledger[id];
    writeLedger(ledger);
  } catch {
      // ignore
    }
}

/** Best-effort usage: ledger sum + navigator.storage estimate. Never throws. */
export async function storageUsage(): Promise<StorageUsageInfo> {
  let ledgerBytes: number | null = null;
  try {
    const ledger = readLedger();
    ledgerBytes = Object.values(ledger).reduce((n, r) => n + (r.bytes || 0), 0);
  } catch {
    ledgerBytes = null;
  }
  let cacheBytes: number | null = null;
  let quotaBytes: number | null = null;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      cacheBytes = typeof est.usage === 'number' ? est.usage : null;
      quotaBytes = typeof est.quota === 'number' ? est.quota : null;
    }
  } catch {
    cacheBytes = null;
  }
  return {
    ledgerBytes,
    cacheBytes,
    quotaBytes,
    detail: 'ledgerBytes sums model downloads recorded in localStorage; cacheBytes is the whole origin storage estimate (best-effort).',
  };
}
