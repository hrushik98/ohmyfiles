import type { FileJob, ProcessingResult, Progress } from './types';

/**
 * SVG Rasterizer. Workers cannot decode SVG (createImageBitmap rejects it), so this one tool
 * runs on the page. The SVG is drawn through an <img>, which never runs scripts and never
 * loads outside files, so an untrusted SVG cannot reach the network.
 */

const MAX_SIDE = 16384;
const MAX_PIXELS = 50_000_000;

/** Reads a CSS length such as "120", "120px" or "2in" as pixels. Percentages and unknown units give 0. */
function pixels(value: string | null): number {
  const match = /^\s*([0-9]*\.?[0-9]+(?:e[-+]?[0-9]+)?)\s*(px|pt|pc|mm|cm|in)?\s*$/i.exec(value ?? '');
  if (!match) return 0;
  const unit = { px: 1, pt: 96 / 72, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96 }[(match[2] ?? 'px').toLowerCase()] ?? 1;
  return Number(match[1]) * unit;
}

/** The size the drawing asks for: its width and height, else its viewBox, else the browser default of 300 x 150. */
export function svgSize(root: Element): { width: number; height: number } {
  const box = (root.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  const boxW = box.length === 4 && box[2] > 0 ? box[2] : 0, boxH = box.length === 4 && box[3] > 0 ? box[3] : 0;
  let width = pixels(root.getAttribute('width')), height = pixels(root.getAttribute('height'));
  if (width && !height) height = boxW ? width * boxH / boxW : 150;
  else if (height && !width) width = boxH ? height * boxW / boxH : 300;
  else if (!width && !height) { width = boxW || 300; height = boxH || 150; }
  return { width, height };
}

async function rasterize(file: File, o: FileJob['options']) {
  const doc = new DOMParser().parseFromString(await file.text(), 'image/svg+xml');
  const root = doc.documentElement;
  if (doc.querySelector('parsererror') || root.localName !== 'svg') throw new Error(`${file.name} is not a valid SVG file. Open it in a vector editor and save it again.`);
  const natural = svgSize(root);
  const mode = String(o.sizeMode ?? 'width');
  const scale = mode === 'scale' ? Number(o.scale) || 1 : mode === 'height' ? (Number(o.height) || natural.height) / natural.height : (Number(o.width) || natural.width) / natural.width;
  const width = Math.round(natural.width * scale), height = Math.round(natural.height * scale);
  if (width < 1 || height < 1) throw new Error('The size is too small. The picture needs at least 1 pixel in each direction.');
  if (width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) throw new Error(`${width} x ${height} pixels is too big. The limit is ${MAX_SIDE} pixels per side and 50 megapixels.`);
  // Give the drawing the exact output size, so the browser renders the vectors at that size instead of stretching a small bitmap.
  if (!root.getAttribute('viewBox')) root.setAttribute('viewBox', `0 0 ${natural.width} ${natural.height}`);
  root.setAttribute('width', String(width));
  root.setAttribute('height', String(height));
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(doc)], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.decoding = 'async';
    await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error(`${file.name} could not be drawn. The SVG may be damaged.`)); image.src = url; });
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This browser could not create a drawing surface for the image.');
    const format = o.format === 'jpg' || o.format === 'webp' ? o.format : 'png';
    const background = format === 'jpg' || o.transparent === false ? (typeof o.bgColor === 'string' && /^#[0-9a-f]{6}$/i.test(o.bgColor) ? o.bgColor : '#ffffff') : null;
    if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, width, height); }
    ctx.drawImage(image, 0, 0, width, height);
    const mime = format === 'jpg' ? 'image/jpeg' : `image/${format}`;
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, mime, Math.min(100, Math.max(1, Number(o.quality) || 90)) / 100));
    if (!blob || blob.type !== mime) throw new Error(`This browser cannot save ${format.toUpperCase()} images. Choose PNG instead.`);
    return { name: `${file.name.replace(/\.[^.]+$/, '') || 'image'}-${width}x${height}.${format}`, blob };
  } finally { URL.revokeObjectURL(url); }
}

export async function rasterizeSvg(job: FileJob, onProgress: (value: Progress) => void): Promise<ProcessingResult> {
  const started = performance.now();
  const files = [];
  for (let i = 0; i < job.inputs.length; i++) {
    onProgress({ progress: i / job.inputs.length, stage: `Drawing SVG ${i + 1} of ${job.inputs.length}` });
    files.push(await rasterize(job.inputs[i], job.options));
  }
  return { files, inputBytes: job.inputs.reduce((sum, file) => sum + file.size, 0), outputBytes: files.reduce((sum, file) => sum + file.blob.size, 0), processingTimeMs: performance.now() - started, engineUsed: 'Browser SVG renderer' };
}
