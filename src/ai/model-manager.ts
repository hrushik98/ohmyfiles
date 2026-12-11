/**
 * model-manager.ts - explicit, user-gated management of the local models.
 *
 * The models are the offline pack groups that the build writes to /offline-pack.json
 * (see scripts/prerender.mjs). Downloading here stores exactly those files in the same
 * cache the service worker answers from, so what this page downloads is what the tools load.
 *
 * - Nothing is fetched until ensureDownload() is called.
 * - Status and sizes are read from Cache Storage itself, never from a separate record
 *   that could drift from what is really stored.
 * - Every file is same-origin. Nothing is pulled from a third-party host.
 */
import { getPack, type Pack } from '../offline/engine-cache';

export interface ModelEntry {
  id: string;
  /** Offline pack group that holds this model's files. */
  pack: string;
  name: string;
  model: string;
  license: string;
  /** Tool ids (src/tools/registry.json) that load this model. */
  tools: string[];
  memoryEstimateMB: number;
  description: string;
  /** What a tool page calls the download, as in "downloads the speech-to-text model". */
  downloadLabel: string;
}

export type ModelState = 'cached' | 'partial' | 'missing' | 'unknown';

export interface ModelStatus {
  id: string;
  state: ModelState;
  cachedAssets: number;
  totalAssets: number;
  /** Bytes of this model stored on the device right now. */
  cachedBytes: number;
  /** Size of the complete download. */
  totalBytes: number;
}

export interface EnsureDownloadOptions {
  onProgress?: (doneFiles: number, totalFiles: number) => void;
  signal?: AbortSignal;
}

export interface StorageUsageInfo {
  /** Bytes of all listed models stored on the device. */
  modelBytes: number;
  /** Everything this site stores in the browser (best effort), and the browser's limit. */
  usageBytes: number | null;
  quotaBytes: number | null;
}

/** Every tool that needs a model, and nothing else. Tools not listed here run without one. */
export const MODEL_CATALOG: ModelEntry[] = [
  {
    id: 'whisper-transcribe',
    pack: 'transcription',
    name: 'Speech to text',
    model: 'Whisper tiny, run with Transformers.js',
    license: 'MIT (model), Apache-2.0 (runtime)',
    tools: ['audio-transcribe'],
    memoryEstimateMB: 512,
    description: 'Turns speech into text. It is the smallest Whisper model, so it is quick but makes more mistakes than large server models, most of all with noise, accents and names.',
    downloadLabel: 'the speech-to-text model',
  },
  {
    id: 'imgly-background',
    pack: 'background_removal',
    name: 'Background removal',
    model: 'ISNet, from the IMG.LY background removal project',
    license: 'AGPL-3.0',
    tools: ['image-remove-background'],
    memoryEstimateMB: 1024,
    description: 'Finds the main subject of a picture and cuts it out. Hair, glass and shadows are estimates. Large pictures are slow on phones.',
    downloadLabel: 'the background removal model',
  },
  {
    id: 'tesseract-ocr',
    pack: 'ocr',
    name: 'Text recognition (OCR)',
    model: 'Tesseract with its language data',
    license: 'Apache-2.0',
    tools: ['pdf-ocr'],
    memoryEstimateMB: 256,
    description: 'Reads printed text from scans and photos. Handwriting and faint or skewed scans stay unreliable.',
    downloadLabel: 'the text recognition engine with the data for the chosen language',
  },
];

/** Full catalog copy. Never triggers network access. */
export function getCatalog(): ModelEntry[] {
  return MODEL_CATALOG.map((e) => ({ ...e, tools: [...e.tools] }));
}

export function getEntry(id: string): ModelEntry | null {
  return MODEL_CATALOG.find((e) => e.id === id) ?? null;
}

const assetsOf = (pack: Pack, entry: ModelEntry) => pack.groups[entry.pack]?.assets ?? [];

/** What is really in Cache Storage for each model. Reads the manifest and the cache, never the model files' network copies. */
export async function getStatus(): Promise<ModelStatus[]> {
  const pack = await getPack();
  const out: ModelStatus[] = [];
  for (const entry of MODEL_CATALOG) {
    const assets = assetsOf(pack, entry);
    let cachedAssets = 0;
    let cachedBytes = 0;
    let inspectable = typeof caches !== 'undefined';
    if (inspectable) {
      try {
        for (const asset of assets) {
          const hit = await caches.match(asset, { ignoreVary: true });
          if (!hit) continue;
          cachedAssets++;
          cachedBytes += (await hit.blob()).size;
        }
      } catch {
        inspectable = false;
      }
    }
    out.push({
      id: entry.id,
      state: !inspectable || !assets.length ? 'unknown' : cachedAssets === assets.length ? 'cached' : cachedAssets > 0 ? 'partial' : 'missing',
      cachedAssets,
      totalAssets: assets.length,
      cachedBytes,
      totalBytes: pack.groups[entry.pack]?.bytes ?? 0,
    });
  }
  return out;
}

/** The model a tool loads when it runs, or null for the many tools that need none. Never triggers network access. */
export const modelFor = (toolId: string): ModelEntry | null => MODEL_CATALOG.find((e) => e.tools.includes(toolId)) ?? null;

export interface PendingDownload {
  entry: ModelEntry;
  /** Bytes a run of the tool still has to fetch. 0 when everything it needs is on this device. */
  bytes: number;
}

/**
 * What pressing the run button of a tool will download right now, or null for a tool that needs no model.
 * Sizes come from the build manifest and "already here" from Cache Storage, so the answer cannot drift from
 * what is really served and stored. Never downloads a model file.
 */
export async function pendingDownload(toolId: string, options: { language?: string } = {}): Promise<PendingDownload | null> {
  const entry = modelFor(toolId);
  if (!entry) return null;
  const group = (await getPack()).groups[entry.pack];
  const sizes = group?.sizes;
  if (!group?.assets.length || !sizes) throw new Error(`The files for "${entry.name}" are not part of this build.`);
  const stored = async (asset: string) => {
    try { return typeof caches !== 'undefined' && !!(await caches.match(asset, { ignoreVary: true })); } catch { return false; }
  };
  let needed = group.assets;
  if (entry.id === 'tesseract-ocr') {
    // One OCR run loads the worker, the chosen language and a single engine build, which Tesseract picks by the
    // device's SIMD support. The other languages and builds in the pack are not fetched.
    const cores = group.assets.filter((asset) => asset.endsWith('-lstm.wasm.js'));
    const storedCore = (await Promise.all(cores.map(async (asset) => ((await stored(asset)) ? asset : null)))).find((asset) => asset !== null);
    const core = storedCore ?? [...cores].sort((a, b) => sizes[b] - sizes[a])[0];
    const language = `/${options.language || 'eng'}.traineddata.gz`;
    needed = [...group.assets.filter((asset) => asset.endsWith('/worker.min.js') || asset.endsWith(language)), ...(core ? [core] : [])];
  }
  let bytes = 0;
  for (const asset of needed) if (!(await stored(asset))) bytes += sizes[asset] ?? 0;
  return { entry, bytes };
}

/**
 * Explicit download: fetch every file of the model that is not stored yet and put it in the
 * offline cache. A file is stored only after it arrived completely, so a cancelled or failed
 * download leaves whole files behind and can be continued later.
 */
export async function ensureDownload(entry: ModelEntry, opts?: EnsureDownloadOptions): Promise<void> {
  if (typeof caches === 'undefined') throw new Error('This browser does not allow offline storage here, so the model cannot be saved.');
  const pack = await getPack();
  const assets = assetsOf(pack, entry);
  if (!assets.length) throw new Error(`The files for "${entry.name}" are not part of this build.`);
  const cache = await caches.open(pack.cacheName);
  let done = 0;
  opts?.onProgress?.(done, assets.length);
  for (const asset of assets) {
    if (opts?.signal?.aborted) throw new Error('Download cancelled.');
    if (!(await caches.match(asset, { ignoreVary: true }))) {
      let response: Response;
      try {
        response = await fetch(asset, { signal: opts?.signal });
      } catch {
        throw new Error(opts?.signal?.aborted ? 'Download cancelled.' : 'The download stopped. Check your connection and press Download again to continue.');
      }
      if (!response.ok) throw new Error(`The download failed (error ${response.status}). Try again in a moment.`);
      try {
        await cache.put(asset, response);
      } catch {
        throw new Error(opts?.signal?.aborted ? 'Download cancelled.' : 'The model could not be saved. The browser may be out of storage space.');
      }
    }
    opts?.onProgress?.(++done, assets.length);
  }
}

/** Removes the model's files from every cache of this site. Never throws for a model that is not stored. */
export async function deleteModel(id: string): Promise<void> {
  const entry = getEntry(id);
  if (!entry || typeof caches === 'undefined') return;
  const assets = assetsOf(await getPack(), entry);
  for (const key of await caches.keys()) {
    const cache = await caches.open(key);
    for (const asset of assets) await cache.delete(asset, { ignoreVary: true });
  }
}

/** Space used by the listed models, plus the browser's own estimate for the whole site. Never throws. */
export async function storageUsage(): Promise<StorageUsageInfo> {
  let modelBytes = 0;
  try {
    modelBytes = (await getStatus()).reduce((sum, s) => sum + s.cachedBytes, 0);
  } catch {
    modelBytes = 0;
  }
  let usageBytes: number | null = null;
  let quotaBytes: number | null = null;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      usageBytes = typeof est.usage === 'number' ? est.usage : null;
      quotaBytes = typeof est.quota === 'number' ? est.quota : null;
    }
  } catch {
    usageBytes = null;
  }
  return { modelBytes, usageBytes, quotaBytes };
}
