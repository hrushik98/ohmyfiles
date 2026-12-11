// A lossless PNG encoder that writes much smaller files than the browser's own.
// The browser always stores four 8-bit channels per pixel with fast compression. This encoder stores only what the
// picture needs (a palette for up to 256 colours, grey without colour channels, no alpha channel for an opaque
// picture), picks a filter for each row and compresses harder. Pixels come out exactly as they went in.
import { zlibSync } from 'fflate';

/** Above this the browser's encoder is used: this one would need too much time and memory. */
const MAX_PIXELS = 40_000_000;

/** Up to this size the slowest, tightest compression level is used. Larger pictures go to the browser's own, much faster, compressor. */
const THOROUGH_PIXELS = 2_000_000;

/**
 * Compresses the filtered rows in the zlib format PNG uses.
 * Measured on a 16 megapixel cut-out in Chrome: level 9 of the bundled compressor took about 7 seconds and
 * level 7 about 3. The browser's built-in compressor was faster again and its file slightly smaller.
 */
async function deflate(rows: Uint8Array<ArrayBuffer>, pixels: number): Promise<Uint8Array> {
  if (pixels <= THOROUGH_PIXELS) return zlibSync(rows, { level: 9 });
  if (typeof CompressionStream === 'undefined') return zlibSync(rows, { level: 7 });
  return new Uint8Array(await new Response(new Blob([rows]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; }
  return table;
})();
function crc32(bytes: Uint8Array, start: number, end: number): number {
  let crc = 0xffffffff;
  for (let i = start; i < end; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
export function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out, 4, 8 + data.length));
  return out;
}
export const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

/** What the pixels need: the distinct colours when there are at most 256, and whether any pixel is see-through or coloured. */
function analyse(pixels: Uint32Array) {
  const colours = new Map<number, number>();
  let opaque = true, grey = true, last = -1;
  for (let i = 0; i < pixels.length; i++) {
    const pixel = pixels[i];
    if (pixel === last) continue;
    last = pixel;
    if (pixel >>> 24 !== 255) opaque = false;
    const r = pixel & 255;
    if (grey && (r !== ((pixel >>> 8) & 255) || r !== ((pixel >>> 16) & 255))) grey = false;
    if (colours.size <= 256 && !colours.has(pixel)) colours.set(pixel, colours.size);
  }
  return { opaque, grey, palette: colours.size <= 256 ? [...colours.keys()] : null };
}

/** Rows of palette indexes, packed to 1, 2, 4 or 8 bits each. Every row starts with filter type 0 (none). */
function indexedRows(pixels: Uint32Array, width: number, height: number, palette: number[], depth: number): Uint8Array<ArrayBuffer> {
  const index = new Map(palette.map((colour, i) => [colour, i]));
  const stride = Math.ceil(width * depth / 8) + 1;
  const out = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const row = y * stride + 1;
    let last = -1, lastIndex = 0;
    for (let x = 0; x < width; x++) {
      const pixel = pixels[y * width + x];
      if (pixel !== last) { last = pixel; lastIndex = index.get(pixel)!; }
      if (depth === 8) out[row + x] = lastIndex;
      else out[row + ((x * depth) >> 3)] |= lastIndex << (8 - depth - ((x * depth) & 7));
    }
  }
  return out;
}

/**
 * Rows of 8-bit samples with the PNG filter that leaves the smallest values, chosen row by row
 * (the "minimum sum of absolute differences" rule from the PNG specification).
 */
function filteredRows(samples: Uint8Array, width: number, height: number, channels: number): Uint8Array<ArrayBuffer> {
  const length = width * channels, stride = length + 1;
  const out = new Uint8Array(stride * height);
  const tries = [0, 1, 2, 3, 4].map(() => new Uint8Array(length));
  const empty = new Uint8Array(length);
  for (let y = 0; y < height; y++) {
    const row = samples.subarray(y * length, (y + 1) * length);
    const above = y ? samples.subarray((y - 1) * length, y * length) : empty;
    let none = 0, sub = 0, up = 0, average = 0, paeth = 0;
    for (let i = 0; i < length; i++) {
      const value = row[i], a = i >= channels ? row[i - channels] : 0, b = above[i], c = i >= channels ? above[i - channels] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      let v = value; tries[0][i] = v; none += v < 128 ? v : 256 - v;
      v = (value - a) & 255; tries[1][i] = v; sub += v < 128 ? v : 256 - v;
      v = (value - b) & 255; tries[2][i] = v; up += v < 128 ? v : 256 - v;
      v = (value - ((a + b) >> 1)) & 255; tries[3][i] = v; average += v < 128 ? v : 256 - v;
      v = (value - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255; tries[4][i] = v; paeth += v < 128 ? v : 256 - v;
    }
    const sums = [none, sub, up, average, paeth];
    let best = 0;
    for (let f = 1; f < 5; f++) if (sums[f] < sums[best]) best = f;
    out[y * stride] = best;
    out.set(tries[best], y * stride + 1);
  }
  return out;
}

/** Encodes straight (not premultiplied) RGBA pixels, as returned by getImageData, as a PNG file. */
export async function encodePng(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): Promise<Uint8Array<ArrayBuffer>> {
  const count = width * height;
  const pixels = new Uint32Array(rgba.buffer, rgba.byteOffset, count);
  const { opaque, grey, palette } = analyse(pixels);
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width); view.setUint32(4, height);
  const chunks: Uint8Array[] = [];
  let rows: Uint8Array<ArrayBuffer>;
  // Grey pictures with many levels compress better as filtered grey samples than as palette indexes.
  if (palette && !(grey && opaque && palette.length > 16)) {
    // See-through colours first, so the transparency list can stop at the last one.
    palette.sort((a, b) => (a >>> 24) - (b >>> 24));
    const depth = palette.length <= 2 ? 1 : palette.length <= 4 ? 2 : palette.length <= 16 ? 4 : 8;
    header[8] = depth; header[9] = 3;
    const table = new Uint8Array(palette.length * 3);
    palette.forEach((colour, i) => { table[i * 3] = colour & 255; table[i * 3 + 1] = (colour >>> 8) & 255; table[i * 3 + 2] = (colour >>> 16) & 255; });
    chunks.push(pngChunk('PLTE', table));
    const seeThrough = palette.filter(colour => colour >>> 24 !== 255);
    if (seeThrough.length) chunks.push(pngChunk('tRNS', Uint8Array.from(seeThrough, colour => colour >>> 24)));
    rows = indexedRows(pixels, width, height, palette, depth);
  } else {
    // PNG colour types: 0 grey, 2 RGB, 4 grey with alpha, 6 RGB with alpha.
    const colourChannels = grey ? 1 : 3, channels = colourChannels + (opaque ? 0 : 1);
    header[8] = 8; header[9] = (grey ? 0 : 2) + (opaque ? 0 : 4);
    const samples = new Uint8Array(count * channels);
    for (let i = 0, o = 0; i < count; i++) {
      const s = i * 4;
      samples[o++] = rgba[s];
      if (!grey) { samples[o++] = rgba[s + 1]; samples[o++] = rgba[s + 2]; }
      if (!opaque) samples[o++] = rgba[s + 3];
    }
    rows = filteredRows(samples, width, height, channels);
  }
  const parts = [PNG_SIGNATURE, pngChunk('IHDR', header), ...chunks, pngChunk('IDAT', await deflate(rows, count)), pngChunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { out.set(part, offset); offset += part.length; }
  return out;
}

/** The canvas as a PNG from this encoder. A very large picture, or one there is no memory to copy, is left to the browser's encoder. */
export async function canvasToPng(canvas: OffscreenCanvas): Promise<Blob> {
  const ctx = canvas.width * canvas.height <= MAX_PIXELS ? canvas.getContext('2d') : null;
  if (ctx) {
    try {
      return new Blob([await encodePng(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)], { type: 'image/png' });
    } catch { /* Out of memory: fall through to the browser, whose file is larger but still a correct PNG. */ }
  }
  return canvas.convertToBlob({ type: 'image/png' });
}
