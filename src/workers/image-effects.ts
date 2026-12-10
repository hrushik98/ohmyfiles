import type { FileJob, OutputFile } from '../processing/types';

/**
 * Image effect tools that run inside image.worker.ts:
 * blur and pixelate, borders and rounded corners, collage, sprite sheet, palette.
 * (The SVG rasterizer needs a DOM to decode SVG and lives in src/processing/svg-raster.ts.)
 */
export const EFFECT_TOOLS = new Set(['image-blur-pixelate', 'image-borders', 'image-collage', 'image-sprite-sheet', 'image-palette']);

type Options = FileJob['options'];
type Report = (progress: number, stage: string) => void;
type Format = 'png' | 'jpg' | 'webp';

const MAX_PIXELS = 50_000_000;
const MAX_SIDE = 16384;

const stem = (name: string) => name.replace(/\.[^.]+$/, '') || 'image';
const num = (value: unknown, fallback: number, min: number, max: number) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const int = (value: unknown, fallback: number, min: number, max: number) => Math.round(num(value, fallback, min, max));
const colour = (value: unknown, fallback: string) => (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback);
const hex = (r: number, g: number, b: number) => '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');

function checkSize(width: number, height: number) {
  if (width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) {
    throw new Error(`The result would be ${width} x ${height} pixels. The limit is ${MAX_SIDE} pixels per side and 50 megapixels. Use smaller values.`);
  }
}

async function decode(file: File): Promise<ImageBitmap> {
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); }
  catch { throw new Error(`${file.name} could not be read as an image. It may be damaged or in a format this browser cannot open.`); }
  if (bitmap.width * bitmap.height > MAX_PIXELS) { bitmap.close(); throw new Error(`${file.name} is larger than 50 megapixels. Resize it first.`); }
  return bitmap;
}

function context(canvas: OffscreenCanvas, readback = false) {
  const ctx = canvas.getContext('2d', readback ? { willReadFrequently: true } : undefined);
  if (!ctx) throw new Error('This browser could not create a drawing surface for the image.');
  return ctx;
}

function pickFormat(value: unknown, fallback: Format): Format {
  return value === 'png' || value === 'jpg' || value === 'webp' ? value : fallback;
}

async function encode(canvas: OffscreenCanvas, format: Format, quality: unknown): Promise<Blob> {
  const mime = format === 'jpg' ? 'image/jpeg' : `image/${format}`;
  const blob = await canvas.convertToBlob({ type: mime, quality: num(quality, 90, 1, 100) / 100 });
  if (blob.type !== mime) throw new Error(`This browser cannot save ${format.toUpperCase()} images. Choose PNG instead.`);
  return blob;
}

export async function processEffect(job: FileJob, report: Report): Promise<OutputFile[]> {
  if (job.toolId === 'image-collage') return collage(job, report);
  if (job.toolId === 'image-sprite-sheet') return spriteSheet(job, report);
  const outputs: OutputFile[] = [];
  for (let i = 0; i < job.inputs.length; i++) {
    report(i / job.inputs.length, `Processing image ${i + 1} of ${job.inputs.length}`);
    const file = job.inputs[i];
    if (job.toolId === 'image-blur-pixelate') outputs.push(await blurPixelate(file, job.options));
    else if (job.toolId === 'image-borders') outputs.push(await borders(file, job.options));
    else outputs.push(await palette(file, job.options));
  }
  return outputs;
}

// ---------------------------------------------------------------------------
// Blur and pixelate
// ---------------------------------------------------------------------------

/** Regions arrive as a JSON list of [x, y, width, height] in image pixels. They are clipped to the image. */
export function parseRegions(value: unknown, width: number, height: number): [number, number, number, number][] {
  let list: unknown;
  try { list = JSON.parse(String(value || '[]')); } catch { list = []; }
  if (!Array.isArray(list)) return [];
  const regions: [number, number, number, number][] = [];
  for (const item of list) {
    if (!Array.isArray(item) || item.length < 4 || !item.slice(0, 4).every(v => Number.isFinite(Number(v)))) continue;
    const [rx, ry, rw, rh] = item.slice(0, 4).map(v => Math.round(Number(v)));
    const x0 = Math.max(0, Math.min(width, rx)), y0 = Math.max(0, Math.min(height, ry));
    const x1 = Math.max(0, Math.min(width, rx + rw)), y1 = Math.max(0, Math.min(height, ry + rh));
    if (x1 > x0 && y1 > y0) regions.push([x0, y0, x1 - x0, y1 - y0]);
  }
  return regions;
}

/** One box-blur pass over a single channel, edges repeated, so nothing outside the region leaks in. */
function boxPass(src: Float32Array, dst: Float32Array, w: number, h: number, radius: number, horizontal: boolean) {
  const lines = horizontal ? h : w, length = horizontal ? w : h, step = horizontal ? 1 : w, span = radius * 2 + 1;
  for (let line = 0; line < lines; line++) {
    const start = horizontal ? line * w : line;
    let sum = 0;
    for (let k = -radius; k <= radius; k++) sum += src[start + Math.min(length - 1, Math.max(0, k)) * step];
    for (let i = 0; i < length; i++) {
      dst[start + i * step] = sum / span;
      sum += src[start + Math.min(length - 1, i + radius + 1) * step] - src[start + Math.max(0, i - radius) * step];
    }
  }
}

/** Three box passes in each direction: a close match for a Gaussian blur, identical in every browser. */
function blurChannel(buffer: Float32Array, scratch: Float32Array, w: number, h: number, radius: number) {
  for (let pass = 0; pass < 3; pass++) { boxPass(buffer, scratch, w, h, radius, true); boxPass(scratch, buffer, w, h, radius, false); }
}

function blurRegion(image: ImageData, radius: number) {
  const { data, width: w, height: h } = image, count = w * h;
  const buffer = new Float32Array(count), scratch = new Float32Array(count);
  let opaque = true;
  for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) { opaque = false; break; }
  let alpha: Float32Array | null = null;
  if (!opaque) {
    alpha = new Float32Array(count);
    for (let i = 0; i < count; i++) alpha[i] = data[i * 4 + 3];
    blurChannel(alpha, scratch, w, h, radius);
  }
  for (let c = 0; c < 3; c++) {
    // Colour is weighted by opacity so transparent pixels do not darken the blur.
    for (let i = 0; i < count; i++) buffer[i] = opaque ? data[i * 4 + c] : data[i * 4 + c] * data[i * 4 + 3] / 255;
    blurChannel(buffer, scratch, w, h, radius);
    for (let i = 0; i < count; i++) data[i * 4 + c] = alpha ? (alpha[i] > 0 ? buffer[i] * 255 / alpha[i] : 0) : buffer[i];
  }
  if (alpha) for (let i = 0; i < count; i++) data[i * 4 + 3] = alpha[i];
}

function pixelateRegion(image: ImageData, size: number) {
  const { data, width: w, height: h } = image;
  for (let by = 0; by < h; by += size) for (let bx = 0; bx < w; bx += size) {
    const x1 = Math.min(w, bx + size), y1 = Math.min(h, by + size);
    let r = 0, g = 0, b = 0, a = 0;
    for (let y = by; y < y1; y++) for (let x = bx; x < x1; x++) { const o = (y * w + x) * 4, al = data[o + 3]; r += data[o] * al; g += data[o + 1] * al; b += data[o + 2] * al; a += al; }
    const pixels = (x1 - bx) * (y1 - by), R = a ? r / a : 0, G = a ? g / a : 0, B = a ? b / a : 0, A = a / pixels;
    for (let y = by; y < y1; y++) for (let x = bx; x < x1; x++) { const o = (y * w + x) * 4; data[o] = R; data[o + 1] = G; data[o + 2] = B; data[o + 3] = A; }
  }
}

async function blurPixelate(file: File, o: Options): Promise<OutputFile> {
  const bitmap = await decode(file);
  try {
    const { width, height } = bitmap;
    const regions = parseRegions(o.regions, width, height);
    if (!regions.length) throw new Error('Mark at least one area to hide. Drag on the picture, or add an area and type its position.');
    const canvas = new OffscreenCanvas(width, height), ctx = context(canvas, true);
    const format = pickFormat(o.format, file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/webp' ? 'webp' : 'png');
    if (format === 'jpg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, width, height); }
    ctx.drawImage(bitmap, 0, 0);
    const strength = int(o.strength, 16, 1, 200);
    for (const [x, y, w, h] of regions) {
      const image = ctx.getImageData(x, y, w, h);
      if (o.effect === 'pixelate') pixelateRegion(image, Math.max(2, strength)); else blurRegion(image, strength);
      ctx.putImageData(image, x, y);
    }
    return { name: `${stem(file.name)}-${o.effect === 'pixelate' ? 'pixelated' : 'blurred'}.${format}`, blob: await encode(canvas, format, o.quality) };
  } finally { bitmap.close(); }
}

// ---------------------------------------------------------------------------
// Borders and rounded corners
// ---------------------------------------------------------------------------

function roundedRect(ctx: OffscreenCanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** The border is added around the picture, so nothing in the picture is covered. Always PNG, so cut corners can be transparent. */
async function borders(file: File, o: Options): Promise<OutputFile> {
  const bitmap = await decode(file);
  try {
    const border = int(o.borderWidth, 0, 0, 2000);
    const outW = bitmap.width + border * 2, outH = bitmap.height + border * 2;
    checkSize(outW, outH);
    const radius = Math.min(int(o.radius, 0, 0, MAX_SIDE), Math.floor(Math.min(outW, outH) / 2));
    if (!border && !radius) throw new Error('Set a border width or a corner radius above 0, otherwise the picture would not change.');
    const background = o.transparentCorners === false ? colour(o.bgColor, '#ffffff') : null;
    const canvas = new OffscreenCanvas(outW, outH), ctx = context(canvas);
    if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, outW, outH); }
    if (border) { roundedRect(ctx, 0, 0, outW, outH, radius); ctx.fillStyle = colour(o.borderColor, '#000000'); ctx.fill(); }
    ctx.save();
    roundedRect(ctx, border, border, bitmap.width, bitmap.height, Math.max(0, radius - border));
    ctx.clip();
    // Clear the border colour from under the picture so see-through pictures stay see-through.
    ctx.clearRect(border, border, bitmap.width, bitmap.height);
    if (background) { ctx.fillStyle = background; ctx.fillRect(border, border, bitmap.width, bitmap.height); }
    ctx.drawImage(bitmap, border, border);
    ctx.restore();
    return { name: `${stem(file.name)}-bordered.png`, blob: await encode(canvas, 'png', 100) };
  } finally { bitmap.close(); }
}

// ---------------------------------------------------------------------------
// Collage
// ---------------------------------------------------------------------------

async function collage(job: FileJob, report: Report): Promise<OutputFile[]> {
  const o = job.options, count = job.inputs.length;
  const cols = Math.min(count, int(o.cols, 0, 0, 50) || Math.ceil(Math.sqrt(count)));
  const rows = Math.ceil(count / cols);
  const cellW = int(o.cellWidth, 800, 16, 8000), cellH = int(o.cellHeight, 800, 16, 8000);
  const gap = int(o.gap, 0, 0, 1000), padding = int(o.padding, 0, 0, 1000);
  const outW = padding * 2 + cols * cellW + (cols - 1) * gap, outH = padding * 2 + rows * cellH + (rows - 1) * gap;
  checkSize(outW, outH);
  const canvas = new OffscreenCanvas(outW, outH), ctx = context(canvas);
  ctx.fillStyle = colour(o.bgColor, '#ffffff');
  ctx.fillRect(0, 0, outW, outH);
  ctx.imageSmoothingQuality = 'high';
  for (let i = 0; i < count; i++) {
    report(i / count, `Placing image ${i + 1} of ${count}`);
    const bitmap = await decode(job.inputs[i]);
    const x = padding + (i % cols) * (cellW + gap), y = padding + Math.floor(i / cols) * (cellH + gap);
    if (o.fit === 'contain') {
      const scale = Math.min(cellW / bitmap.width, cellH / bitmap.height), w = bitmap.width * scale, h = bitmap.height * scale;
      ctx.drawImage(bitmap, x + (cellW - w) / 2, y + (cellH - h) / 2, w, h);
    } else {
      const scale = Math.max(cellW / bitmap.width, cellH / bitmap.height), sw = cellW / scale, sh = cellH / scale;
      ctx.drawImage(bitmap, (bitmap.width - sw) / 2, (bitmap.height - sh) / 2, sw, sh, x, y, cellW, cellH);
    }
    bitmap.close();
  }
  const format = pickFormat(o.format, 'jpg');
  return [{ name: `${stem(job.inputs[0].name)}-collage.${format}`, blob: await encode(canvas, format, o.quality) }];
}

// ---------------------------------------------------------------------------
// Sprite sheet
// ---------------------------------------------------------------------------

async function spriteSheet(job: FileJob, report: Report): Promise<OutputFile[]> {
  const o = job.options, count = job.inputs.length;
  const bitmaps: ImageBitmap[] = [];
  try {
    for (let i = 0; i < count; i++) { report(i / count * 0.5, `Reading frame ${i + 1} of ${count}`); bitmaps.push(await decode(job.inputs[i])); }
    const cols = Math.min(count, int(o.cols, 0, 0, 100) || Math.ceil(Math.sqrt(count)));
    const rows = Math.ceil(count / cols);
    const cellW = Math.max(...bitmaps.map(b => b.width)), cellH = Math.max(...bitmaps.map(b => b.height));
    const gap = int(o.gap, 0, 0, 1000), padding = int(o.padding, 0, 0, 1000);
    const outW = padding * 2 + cols * cellW + (cols - 1) * gap, outH = padding * 2 + rows * cellH + (rows - 1) * gap;
    checkSize(outW, outH);
    const canvas = new OffscreenCanvas(outW, outH), ctx = context(canvas);
    const base = stem(job.inputs[0].name), imageName = `${base}-sprite-sheet.png`;
    const frames: Record<string, unknown> = {};
    const css: string[] = [`.sprite { display: inline-block; background-image: url('${imageName.replace(/['\\]/g, '\\$&')}'); background-repeat: no-repeat; }`];
    const used = new Set<string>();
    bitmaps.forEach((bitmap, i) => {
      report(0.5 + i / count * 0.4, `Placing frame ${i + 1} of ${count}`);
      // Frames smaller than the cell sit in its centre. The metadata records where each one really is.
      const x = padding + (i % cols) * (cellW + gap) + Math.floor((cellW - bitmap.width) / 2);
      const y = padding + Math.floor(i / cols) * (cellH + gap) + Math.floor((cellH - bitmap.height) / 2);
      ctx.drawImage(bitmap, x, y);
      let key = job.inputs[i].name;
      for (let n = 2; used.has(key); n++) key = `${stem(job.inputs[i].name)}-${n}${job.inputs[i].name.match(/\.[^.]+$/)?.[0] ?? ''}`;
      used.add(key);
      frames[key] = { frame: { x, y, w: bitmap.width, h: bitmap.height }, rotated: false, trimmed: false, spriteSourceSize: { x: 0, y: 0, w: bitmap.width, h: bitmap.height }, sourceSize: { w: bitmap.width, h: bitmap.height } };
      const className = stem(key).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || `frame-${i + 1}`;
      css.push(`.sprite-${className} { width: ${bitmap.width}px; height: ${bitmap.height}px; background-position: -${x}px -${y}px; }`);
    });
    const files: OutputFile[] = [{ name: imageName, blob: await encode(canvas, 'png', 100) }];
    if (o.metadata === 'css') files.push({ name: `${base}-sprite-sheet.css`, blob: new Blob([css.join('\n') + '\n'], { type: 'text/css' }) });
    else if (o.metadata !== 'none') {
      const meta = { app: 'https://ohmyfiles.com', image: imageName, format: 'RGBA8888', size: { w: outW, h: outH }, scale: '1', columns: cols, rows, cell: { w: cellW, h: cellH }, gap, padding };
      files.push({ name: `${base}-sprite-sheet.json`, blob: new Blob([JSON.stringify({ frames, meta }, null, 2) + '\n'], { type: 'application/json' }) });
    }
    return files;
  } finally { for (const bitmap of bitmaps) bitmap.close(); }
}

// ---------------------------------------------------------------------------
// Palette
// ---------------------------------------------------------------------------

interface Cluster { r: number; g: number; b: number; n: number }

/** Dominant colours: pixels are grouped into coarse colour cells, near-identical cells are merged, and each group reports its true average colour. */
export function dominantColours(data: Uint8ClampedArray, limit: number) {
  const cells = new Map<number, Cluster>();
  let total = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    total++;
    const key = (data[i] >> 4) << 8 | (data[i + 1] >> 4) << 4 | data[i + 2] >> 4;
    const cell = cells.get(key);
    if (cell) { cell.r += data[i]; cell.g += data[i + 1]; cell.b += data[i + 2]; cell.n++; }
    else cells.set(key, { r: data[i], g: data[i + 1], b: data[i + 2], n: 1 });
  }
  const groups: Cluster[] = [];
  for (const cell of [...cells.values()].sort((a, b) => b.n - a.n)) {
    const near = groups.find(group => Math.hypot(group.r / group.n - cell.r / cell.n, group.g / group.n - cell.g / cell.n, group.b / group.n - cell.b / cell.n) < 24);
    if (near) { near.r += cell.r; near.g += cell.g; near.b += cell.b; near.n += cell.n; }
    else groups.push({ ...cell });
  }
  return groups.sort((a, b) => b.n - a.n).slice(0, limit).map(group => {
    const rgb = [Math.round(group.r / group.n), Math.round(group.g / group.n), Math.round(group.b / group.n)];
    return { hex: hex(rgb[0], rgb[1], rgb[2]), rgb, percent: Math.round(group.n / total * 1000) / 10 };
  });
}

async function palette(file: File, o: Options): Promise<OutputFile> {
  const bitmap = await decode(file);
  try {
    // Sampling at up to 256 pixels per side keeps large photos fast without changing which colours dominate.
    const scale = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale)), h = Math.max(1, Math.round(bitmap.height * scale));
    const sample = new OffscreenCanvas(w, h), ctx = context(sample, true);
    ctx.drawImage(bitmap, 0, 0, w, h);
    const colours = dominantColours(ctx.getImageData(0, 0, w, h).data, int(o.count, 5, 1, 20));
    if (!colours.length) throw new Error('This picture is fully transparent, so it has no colours to list.');
    const base = `${stem(file.name)}-palette`;
    if (o.format === 'txt') return { name: `${base}.txt`, blob: new Blob([colours.map(c => c.hex).join('\n') + '\n'], { type: 'text/plain' }) };
    if (o.format === 'css') return { name: `${base}.css`, blob: new Blob([`:root {\n${colours.map((c, i) => `  --color-${i + 1}: ${c.hex};`).join('\n')}\n}\n`], { type: 'text/css' }) };
    if (o.format === 'png') {
      const size = 160, strip = new OffscreenCanvas(size * colours.length, size), stripCtx = context(strip);
      colours.forEach((c, i) => { stripCtx.fillStyle = c.hex; stripCtx.fillRect(i * size, 0, size, size); });
      return { name: `${base}.png`, blob: await encode(strip, 'png', 100) };
    }
    const report = { source: file.name, width: bitmap.width, height: bitmap.height, palette: colours.map(c => c.hex), colors: colours };
    return { name: `${base}.json`, blob: new Blob([JSON.stringify(report, null, 2) + '\n'], { type: 'application/json' }) };
  } finally { bitmap.close(); }
}
