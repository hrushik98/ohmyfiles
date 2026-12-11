// Shrinks a PDF until it fits a byte budget. Runs inside the PDF worker.
// Steps, gentlest first: lossless re-save, recompress embedded JPEG images, then (optionally) render pages to images.
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef, type PDFObject } from 'pdf-lib';
import { fail } from './pdf-errors';

export type FitMethod = 'unchanged' | 'lossless' | 'images' | 'rasterized';
export interface FitResult {
  bytes: Uint8Array;
  method: FitMethod;
  /** Set when pages became images: whether the PDF had text (typed or an OCR layer) that is no longer selectable. */
  textRemoved?: boolean;
}
export interface FitOptions {
  allowRasterize: boolean;
  progress: (value: number | null, stage: string) => void;
  /** Renders pages with PDF.js. Only loaded when rasterizing is needed. */
  loadRenderer: () => Promise<{ numPages: number; getPage(n: number): Promise<RenderablePage>; destroy(): Promise<void> }>;
}
export interface RenderablePage {
  getViewport(options: { scale: number }): { width: number; height: number };
  render(options: object): { promise: Promise<void> };
  getTextContent(): Promise<{ items: object[] }>;
  cleanup(): void;
}

// Fine quality steps first, so a loose limit keeps most of the quality instead of jumping straight to 0.75.
const IMAGE_LADDER = [
  { scale: 1, quality: 0.95 }, { scale: 1, quality: 0.9 }, { scale: 1, quality: 0.85 }, { scale: 1, quality: 0.8 },
  { scale: 1, quality: 0.75 }, { scale: 1, quality: 0.7 }, { scale: 1, quality: 0.65 }, { scale: 1, quality: 0.6 },
  { scale: 0.8, quality: 0.6 }, { scale: 0.65, quality: 0.55 },
  { scale: 0.5, quality: 0.5 }, { scale: 0.4, quality: 0.45 }, { scale: 0.3, quality: 0.4 }, { scale: 0.22, quality: 0.35 },
];
const RASTER_LADDER = [
  { dpi: 200, quality: 0.85 }, { dpi: 150, quality: 0.85 }, { dpi: 150, quality: 0.7 }, { dpi: 120, quality: 0.6 }, { dpi: 100, quality: 0.55 }, { dpi: 85, quality: 0.5 },
  { dpi: 72, quality: 0.45 }, { dpi: 60, quality: 0.4 }, { dpi: 50, quality: 0.35 },
];
const MAX_RASTER_PIXELS = 12_000_000;
const MAX_RASTER_PAGES = 100;

const name = (value: string) => PDFName.of(value);
const kb = (bytes: number) => `${Math.ceil(bytes / 1024)} KB`;

interface ImageCandidate { ref: PDFRef; width: number; height: number; size: number; }

function isDct(filter: PDFObject | undefined): boolean {
  if (filter === name('DCTDecode')) return true;
  return filter instanceof PDFArray && filter.size() === 1 && filter.get(0) === name('DCTDecode');
}

/** RGB or gray JPEG images that can be decoded and re-encoded without changing their meaning. */
export function findJpegImages(doc: PDFDocument): ImageCandidate[] {
  const found: ImageCandidate[] = [];
  for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue;
    const dict = object.dict;
    if (dict.get(name('Subtype')) !== name('Image') || !isDct(dict.get(name('Filter')))) continue;
    if (dict.has(name('Decode')) || dict.get(name('Mask')) instanceof PDFArray) continue;
    const colorSpace = dict.lookup(name('ColorSpace'));
    let components = 0;
    if (colorSpace === name('DeviceRGB')) components = 3;
    else if (colorSpace === name('DeviceGray')) components = 1;
    else if (colorSpace instanceof PDFArray && colorSpace.get(0) === name('ICCBased')) {
      const profile = colorSpace.lookup(1);
      const n = profile instanceof PDFRawStream ? profile.dict.lookup(name('N')) : undefined;
      components = n instanceof PDFNumber ? n.asNumber() : 0;
    }
    if (components !== 1 && components !== 3) continue;
    const width = dict.lookup(name('Width'));
    const height = dict.lookup(name('Height'));
    if (!(width instanceof PDFNumber) || !(height instanceof PDFNumber)) continue;
    if (object.contents.length < 8 * 1024) continue;
    found.push({ ref, width: width.asNumber(), height: height.asNumber(), size: object.contents.length });
  }
  return found;
}

async function save(doc: PDFDocument): Promise<Uint8Array> {
  return doc.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false });
}

async function recompressImages(original: Uint8Array, step: { scale: number; quality: number }): Promise<Uint8Array> {
  const doc = await PDFDocument.load(original, { updateMetadata: false });
  for (const image of findJpegImages(doc)) {
    const stream = doc.context.lookup(image.ref) as PDFRawStream;
    let bitmap: ImageBitmap;
    try { bitmap = await createImageBitmap(new Blob([stream.contents as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' })); } catch { continue; }
    const width = Math.max(1, Math.round(bitmap.width * step.scale));
    const height = Math.max(1, Math.round(bitmap.height * step.scale));
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const encoded = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: step.quality })).arrayBuffer());
    if (encoded.length >= stream.contents.length) continue;
    const dict = stream.dict as PDFDict;
    dict.set(name('Width'), PDFNumber.of(width));
    dict.set(name('Height'), PDFNumber.of(height));
    dict.set(name('ColorSpace'), name('DeviceRGB'));
    dict.set(name('BitsPerComponent'), PDFNumber.of(8));
    dict.set(name('Filter'), name('DCTDecode'));
    dict.delete(name('DecodeParms'));
    doc.context.assign(image.ref, PDFRawStream.of(dict, encoded));
  }
  return save(doc);
}

async function rasterize(renderer: Awaited<ReturnType<FitOptions['loadRenderer']>>, step: { dpi: number; quality: number }, progress: FitOptions['progress']): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  for (let n = 1; n <= renderer.numPages; n++) {
    progress((n - 1) / renderer.numPages, `Rendering page ${n} of ${renderer.numPages} at ${Math.round(step.dpi)} DPI`);
    const page = await renderer.getPage(n);
    const points = page.getViewport({ scale: 1 });
    const scale = Math.min(step.dpi / 72, Math.sqrt(MAX_RASTER_PIXELS / (points.width * points.height)));
    const viewport = page.getViewport({ scale });
    const canvas = new OffscreenCanvas(Math.max(1, Math.ceil(viewport.width)), Math.max(1, Math.ceil(viewport.height)));
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    const jpeg = await out.embedJpg(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: step.quality })).arrayBuffer());
    out.addPage([points.width, points.height]).drawImage(jpeg, { x: 0, y: 0, width: points.width, height: points.height });
    page.cleanup();
  }
  return save(out);
}

/** Whether any page has text a reader could select or search, including an invisible OCR layer. */
async function hasText(renderer: Awaited<ReturnType<FitOptions['loadRenderer']>>): Promise<boolean> {
  for (let n = 1; n <= renderer.numPages; n++) {
    const page = await renderer.getPage(n);
    const { items } = await page.getTextContent();
    page.cleanup();
    if (items.some(item => 'str' in item && typeof item.str === 'string' && item.str.trim())) return true;
  }
  return false;
}

/** Blends two ladder steps: t = 0 gives a, t = 1 gives b. */
const mix = <T extends Record<string, number>>(a: T, b: T, t: number) => Object.fromEntries(Object.keys(a).map(key => [key, a[key] + (b[key] - a[key]) * t])) as T;
const REFINE_STEPS = 4;

/**
 * Lowest ladder index whose output fits, assuming output shrinks as the index grows,
 * then a few bisection steps between that step and the one before it so the result lands close under the target.
 */
async function searchLadder<T extends Record<string, number>>(ladder: T[], target: number, attempt: (step: T) => Promise<Uint8Array>, record: (bytes: Uint8Array) => void): Promise<Uint8Array | null> {
  const smallest = await attempt(ladder[ladder.length - 1]);
  record(smallest);
  if (smallest.length > target) return null;
  let best = smallest, bestIndex = ladder.length - 1;
  let lo = 0, hi = ladder.length - 2;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const bytes = await attempt(ladder[mid]);
    record(bytes);
    if (bytes.length <= target) { best = bytes; bestIndex = mid; hi = mid - 1; } else lo = mid + 1;
  }
  if (bestIndex === 0) return best;
  let tooBig = 0, fits = 1;
  for (let i = 0; i < REFINE_STEPS; i++) {
    const t = (tooBig + fits) / 2;
    const bytes = await attempt(mix(ladder[bestIndex - 1], ladder[bestIndex], t));
    record(bytes);
    if (bytes.length <= target) { best = bytes; fits = t; } else tooBig = t;
  }
  return best;
}

export async function fitPdfToSize(original: Uint8Array, target: number, options: FitOptions): Promise<FitResult> {
  let smallest = original.length;
  const record = (bytes: Uint8Array) => { smallest = Math.min(smallest, bytes.length); };
  if (original.length <= target) return { bytes: original, method: 'unchanged' };

  options.progress(null, 'Trying lossless compression');
  const lossless = await save(await PDFDocument.load(original, { updateMetadata: false }));
  record(lossless);
  if (lossless.length <= target) return { bytes: lossless, method: 'lossless' };

  const images = findJpegImages(await PDFDocument.load(original, { updateMetadata: false }));
  if (images.length) {
    let tries = 0;
    const fitted = await searchLadder(IMAGE_LADDER, target, step => { options.progress(null, `Recompressing images (try ${++tries})`); return recompressImages(original, step); }, record);
    if (fitted) return { bytes: fitted, method: 'images' };
  }

  if (options.allowRasterize) {
    options.progress(null, 'Loading PDF renderer');
    const renderer = await options.loadRenderer();
    try {
      if (renderer.numPages > MAX_RASTER_PAGES) fail('LIMIT_EXCEEDED', `This PDF has ${renderer.numPages} pages. Converting pages to images works up to ${MAX_RASTER_PAGES} pages, so split it first.`);
      const fitted = await searchLadder(RASTER_LADDER, target, step => rasterize(renderer, step, options.progress), record);
      if (fitted) return { bytes: fitted, method: 'rasterized', textRemoved: await hasText(renderer) };
    } finally { await renderer.destroy(); }
  }

  const hint = options.allowRasterize
    ? 'Split it into smaller parts or remove pages you do not need.'
    : 'Allow converting pages to images, or split it into smaller parts.';
  fail('LIMIT_EXCEEDED', `The smallest we could make this PDF is ${kb(smallest)}, which is still above ${kb(target)}. ${hint}`);
}
