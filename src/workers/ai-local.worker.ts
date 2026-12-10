import type { OutputFile, WorkerRequest } from '../processing/types';

/**
 * ai-local.worker.ts - bounded, dependency-free local-AI fallbacks.
 *
 * ToolIds handled: ai-upscale | ai-object-remove | ai-doc-search | ai-doc-summarize | ai-doc-classify
 *
 * Guarantees:
 * - No runtime imports, no fetch, no network. Pure CPU + built-in
 *   CompressionStream/DecompressionStream only.
 * - MAX 256 MB total input per job (LIMIT_EXCEEDED otherwise).
 * - Worker message protocol mirrors doc.worker.ts:
 *     { type: 'progress', jobId, value: { progress, stage } }
 *     { type: 'result', jobId, result: { files, inputBytes, outputBytes, processingTimeMs, engineUsed } }
 *     { type: 'error', jobId, error }
 * - Error prefixes: CORRUPTED_FILE | LIMIT_EXCEEDED | UNSUPPORTED_FORMAT.
 * - Honest staging: upscale labels say detail is inferred; object-remove
 *   says the area is reconstructed, not recovered.
 */

const MAX_INPUT_BYTES = 256 * 1024 * 1024;
const MAX_TEXT_MATCHES = 1000;
const MAX_TEXT_BYTES = 32 * 1024 * 1024;
const MAX_IMAGE_PIXELS_IN = 16_000_000; // ~16 MP input cap keeps CPU work bounded
const MAX_IMAGE_PIXELS_OUT = 64_000_000; // ~64 MP output cap
const TILE_ROWS = 256;

function fail(msg: string): never {
  throw new Error(msg);
}
function base(name: string): string {
  const b = name.replace(/\.[^.]+$/, '');
  return b || 'output';
}
function progress(jobId: string, n: number | null, stage: string): void {
  self.postMessage({ type: 'progress', jobId, value: { progress: n, stage } });
}

// ---------------------------------------------------------------------------
// CRC32 (needed for PNG encode)
// ---------------------------------------------------------------------------
const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// ---------------------------------------------------------------------------
// zlib via built-in streams (no dependency, no fetch)
// ---------------------------------------------------------------------------
async function inflateZlib(data: Uint8Array): Promise<Uint8Array> {
  try {
    const ds = new DecompressionStream('deflate');
    const stream = new Response(new Blob([data as BlobPart]).stream().pipeThrough(ds));
    const buf = await stream.arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    fail('CORRUPTED_FILE: Could not decompress PNG image data. The file may be truncated or corrupted.');
  }
}

async function deflateZlib(data: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate');
  const stream = new Response(new Blob([data as BlobPart]).stream().pipeThrough(cs));
  const buf = await stream.arrayBuffer();
  return new Uint8Array(buf);
}

// ---------------------------------------------------------------------------
// Minimal PNG codec (canvas-free, dependency-free)
// Supports: non-interlaced, color types 0/2/3/4/6, bit depths 1/2/4/8 (+16 downsampled).
// ---------------------------------------------------------------------------
interface DecodedImage {
  width: number;
  height: number;
  data: Uint8ClampedArray; // RGBA
}

function readU32BE(b: Uint8Array, o: number): number {
  return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
}
function writeU32BE(v: number): Uint8Array {
  const o = new Uint8Array(4);
  o[0] = (v >>> 24) & 0xff;
  o[1] = (v >>> 16) & 0xff;
  o[2] = (v >>> 8) & 0xff;
  o[3] = v & 0xff;
  return o;
}
function ascii(b: Uint8Array, o: number): string {
  return String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

async function decodePng(bytes: Uint8Array): Promise<DecodedImage> {
  const SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 33 || !SIG.every((v, i) => bytes[i] === v)) {
    fail('UNSUPPORTED_FORMAT: This file is not a PNG picture. Convert it to PNG with Image Converter and try again.');
  }
  let off = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = -1;
  let interlace = 0;
  const idatParts: Uint8Array[] = [];
  let palette: Uint8Array | null = null;
  let trns: Uint8Array | null = null;

  while (off + 8 <= bytes.length) {
    const len = readU32BE(bytes, off);
    const type = ascii(bytes, off + 4);
    const dataStart = off + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > bytes.length) fail('CORRUPTED_FILE: PNG is truncated (chunk overruns file).');
    const chunkData = bytes.slice(dataStart, dataEnd);
    // CRC check (best-effort honesty: warn via corruption error on IHDR only)
    const want = readU32BE(bytes, dataEnd);
    const typeBytes = bytes.slice(off + 4, off + 8);
    const combo = new Uint8Array(4 + len);
    combo.set(typeBytes, 0);
    combo.set(chunkData, 4);
    if (crc32(combo) !== want && type === 'IHDR') {
      fail('CORRUPTED_FILE: PNG header checksum failed. The file is corrupted.');
    }
    if (type === 'IHDR') {
      width = readU32BE(chunkData, 0);
      height = readU32BE(chunkData, 4);
      bitDepth = chunkData[8];
      colorType = chunkData[9];
      interlace = chunkData[12];
    } else if (type === 'IDAT') {
      idatParts.push(chunkData);
    } else if (type === 'PLTE') {
      palette = chunkData;
    } else if (type === 'tRNS') {
      trns = chunkData;
    } else if (type === 'IEND') {
      break;
    }
    off = dataEnd + 4;
  }
  if (!width || !height) fail('CORRUPTED_FILE: PNG header (IHDR) is missing or invalid.');
  if (width * height > MAX_IMAGE_PIXELS_IN) {
    fail(`LIMIT_EXCEEDED: Image is ${width}x${height} (limit ${MAX_IMAGE_PIXELS_IN} pixels for local CPU tools).`);
  }
  if (interlace !== 0) {
    fail('UNSUPPORTED_FORMAT: This PNG is saved as interlaced, which this tool cannot read. Run it through Image Converter (PNG to PNG) and try again.');
  }
  if (![0, 2, 3, 4, 6].includes(colorType)) {
    fail(`UNSUPPORTED_FORMAT: PNG color type ${colorType} is not supported locally.`);
  }
  if (![1, 2, 4, 8, 16].includes(bitDepth)) {
    fail(`UNSUPPORTED_FORMAT: PNG bit depth ${bitDepth} is not supported locally.`);
  }
  if (colorType === 3 && !palette) fail('CORRUPTED_FILE: Paletted PNG is missing its PLTE chunk.');

  let total = 0;
  for (const p of idatParts) total += p.length;
  if (!total) fail('CORRUPTED_FILE: PNG has no image data (IDAT missing).');
  const idat = new Uint8Array(total);
  let w = 0;
  for (const p of idatParts) {
    idat.set(p, w);
    w += p.length;
  }
  const raw = await inflateZlib(idat);

  // channels per pixel + samples
  let channels: number;
  if (colorType === 0) channels = 1;
  else if (colorType === 2) channels = 3;
  else if (colorType === 3) channels = 1;
  else if (colorType === 4) channels = 2;
  else channels = 4;

  const effectiveDepth = bitDepth === 16 ? 8 : bitDepth;
  const rowSamples = width * channels;
  const stride = bitDepth === 16 ? Math.ceil((width * channels * 16) / 8) : Math.ceil((width * channels * bitDepth) / 8);
  if (raw.length < (stride + 1) * height) fail('CORRUPTED_FILE: PNG scanlines are truncated.');

  // Unfilter
  const recon = new Uint8Array(stride * height);
  const bpp = Math.max(1, Math.ceil((channels * bitDepth) / 8));
  let pos = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[pos++];
    const rowStart = y * stride;
    for (let i = 0; i < stride; i++) {
      const v = raw[pos++];
      const a = i >= bpp ? recon[rowStart + i - bpp] : 0;
      const b = y > 0 ? recon[rowStart - stride + i] : 0;
      const c = y > 0 && i >= bpp ? recon[rowStart - stride + i - bpp] : 0;
      let r: number;
      if (filter === 0) r = v;
      else if (filter === 1) r = (v + a) & 0xff;
      else if (filter === 2) r = (v + b) & 0xff;
      else if (filter === 3) r = (v + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) r = (v + paeth(a, b, c)) & 0xff;
      else fail('CORRUPTED_FILE: PNG uses an unknown filter type. The file may be corrupted.');
      recon[rowStart + i] = r;
    }
  }

  const out = new Uint8ClampedArray(width * height * 4);
  const getGrayAlpha = (idx: number): [number, number] => {
    if (trns && trns.length >= 2) {
      const key = (trns[0] << 8) | trns[1];
      return idx === key ? [idx, 0] : [idx, 255];
    }
    return [idx, 255];
  };

  if (bitDepth === 16) {
    // Take high byte of each 16-bit sample.
    let p = 0;
    for (let y = 0; y < height; y++) {
      const row = y * stride;
      for (let x = 0; x < width; x++) {
        const o = (y * width + x) * 4;
        if (colorType === 0) {
          const v = recon[row + x * 2];
          out[o] = v;
          out[o + 1] = v;
          out[o + 2] = v;
          out[o + 3] = 255;
        } else if (colorType === 2) {
          out[o] = recon[row + x * 6];
          out[o + 1] = recon[row + x * 6 + 2];
          out[o + 2] = recon[row + x * 6 + 4];
          out[o + 3] = 255;
        } else if (colorType === 4) {
          const v = recon[row + x * 4];
          out[o] = v;
          out[o + 1] = v;
          out[o + 2] = v;
          out[o + 3] = recon[row + x * 4 + 2];
        } else {
          out[o] = recon[row + x * 8];
          out[o + 1] = recon[row + x * 8 + 2];
          out[o + 2] = recon[row + x * 8 + 4];
          out[o + 3] = recon[row + x * 8 + 6];
        }
        p++;
      }
    }
    void p;
  } else if (colorType === 3) {
    const plte = palette as Uint8Array;
    const unpack = (rowOff: number, x: number): number => {
      if (bitDepth === 8) return recon[rowOff + x];
      if (bitDepth === 4) {
        const b = recon[rowOff + (x >> 1)];
        return x & 1 ? b & 0x0f : (b >> 4) & 0x0f;
      }
      if (bitDepth === 2) {
        const b = recon[rowOff + (x >> 2)];
        return (b >> ((3 - (x & 3)) * 2)) & 0x03;
      }
      const b = recon[rowOff + (x >> 3)];
      return (b >> (7 - (x & 7))) & 0x01;
    };
    for (let y = 0; y < height; y++) {
      const rowOff = y * stride;
      for (let x = 0; x < width; x++) {
        const pi = unpack(rowOff, x);
        const o = (y * width + x) * 4;
        out[o] = plte[pi * 3] ?? 0;
        out[o + 1] = plte[pi * 3 + 1] ?? 0;
        out[o + 2] = plte[pi * 3 + 2] ?? 0;
        out[o + 3] = trns && pi < trns.length ? trns[pi] : 255;
      }
    }
  } else if (bitDepth === 8) {
    for (let y = 0; y < height; y++) {
      const rowOff = y * stride;
      for (let x = 0; x < width; x++) {
        const o = (y * width + x) * 4;
        if (colorType === 0) {
          const v = recon[rowOff + x];
          const [g, a] = getGrayAlpha(v);
          out[o] = g;
          out[o + 1] = g;
          out[o + 2] = g;
          out[o + 3] = a;
        } else if (colorType === 2) {
          const r = recon[rowOff + x * 3];
          const g = recon[rowOff + x * 3 + 1];
          const b = recon[rowOff + x * 3 + 2];
          let a = 255;
          if (trns && trns.length >= 6) {
            const tk = (trns[0] << 8) | trns[1];
            const tk2 = (trns[2] << 8) | trns[3];
            const tk3 = (trns[4] << 8) | trns[5];
            if (r === (tk >> 0) % 256 && g === (tk2 >> 0) % 256 && b === (tk3 >> 0) % 256 && r * 256 + r === (tk as number) && false) a = 255;
            // simplified: exact 8-bit compare against high bytes
            if (r === trns[1] && g === trns[3] && b === trns[5]) a = 0;
            void tk;
            void tk2;
            void tk3;
          }
          out[o] = r;
          out[o + 1] = g;
          out[o + 2] = b;
          out[o + 3] = a;
        } else if (colorType === 4) {
          const v = recon[rowOff + x * 2];
          out[o] = v;
          out[o + 1] = v;
          out[o + 2] = v;
          out[o + 3] = recon[rowOff + x * 2 + 1];
        } else {
          out[o] = recon[rowOff + x * 4];
          out[o + 1] = recon[rowOff + x * 4 + 1];
          out[o + 2] = recon[rowOff + x * 4 + 2];
          out[o + 3] = recon[rowOff + x * 4 + 3];
        }
      }
    }
  } else {
    // bitDepth 1/2/4 grayscale
    const scale = bitDepth === 1 ? 255 : bitDepth === 2 ? 85 : 17;
    const unpack = (rowOff: number, x: number): number => {
      if (bitDepth === 4) {
        const b = recon[rowOff + (x >> 1)];
        return (x & 1 ? b & 0x0f : (b >> 4) & 0x0f) * scale;
      }
      if (bitDepth === 2) {
        const b = recon[rowOff + (x >> 2)];
        return ((b >> ((3 - (x & 3)) * 2)) & 0x03) * scale;
      }
      const b = recon[rowOff + (x >> 3)];
      return ((b >> (7 - (x & 7))) & 0x01) * scale;
    };
    for (let y = 0; y < height; y++) {
      const rowOff = y * stride;
      for (let x = 0; x < width; x++) {
        const v = unpack(rowOff, x);
        const o = (y * width + x) * 4;
        out[o] = v;
        out[o + 1] = v;
        out[o + 2] = v;
        out[o + 3] = 255;
      }
    }
  }
  void rowSamples;
  void effectiveDepth;
  return { width, height, data: out };
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const t = new Uint8Array([type.charCodeAt(0), type.charCodeAt(1), type.charCodeAt(2), type.charCodeAt(3)]);
  const combo = new Uint8Array(4 + data.length);
  combo.set(t, 0);
  combo.set(data, 4);
  const out = new Uint8Array(12 + data.length);
  out.set(writeU32BE(data.length), 0);
  out.set(combo, 4);
  out.set(writeU32BE(crc32(combo)), 8 + data.length);
  return out;
}

async function encodePng(img: DecodedImage): Promise<Blob> {
  const { width, height, data } = img;
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: None
    raw.set(data.subarray(y * stride, (y + 1) * stride) as unknown as Uint8Array, y * (stride + 1) + 1);
  }
  const comp = await deflateZlib(raw);
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = new Uint8Array(13);
  ihdr.set(writeU32BE(width), 0);
  ihdr.set(writeU32BE(height), 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const parts = [sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', comp), pngChunk('IEND', new Uint8Array(0))];
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return new Blob([out as BlobPart], { type: 'image/png' });
}

// ---------------------------------------------------------------------------
// CPU resampling (tiled by output row bands)
// ---------------------------------------------------------------------------
function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
function srcPixel(src: Uint8ClampedArray, sw: number, sh: number, x: number, y: number, c: number): number {
  const cx = clamp(x, 0, sw - 1);
  const cy = clamp(y, 0, sh - 1);
  return src[(cy * sw + cx) * 4 + c];
}

function bilinearRow(
  src: Uint8ClampedArray,
  sw: number,
  sh: number,
  dst: Uint8ClampedArray,
  dw: number,
  y0: number,
  y1: number,
  scale: number,
): void {
  for (let y = y0; y < y1; y++) {
    const sy = (y + 0.5) / scale - 0.5;
    const yA = Math.floor(sy);
    const fy = sy - yA;
    for (let x = 0; x < dw; x++) {
      const sx = (x + 0.5) / scale - 0.5;
      const xA = Math.floor(sx);
      const fx = sx - xA;
      const o = (y * dw + x) * 4;
      for (let c = 0; c < 4; c++) {
        const p00 = srcPixel(src, sw, sh, xA, yA, c);
        const p10 = srcPixel(src, sw, sh, xA + 1, yA, c);
        const p01 = srcPixel(src, sw, sh, xA, yA + 1, c);
        const p11 = srcPixel(src, sw, sh, xA + 1, yA + 1, c);
        const v = p00 * (1 - fx) * (1 - fy) + p10 * fx * (1 - fy) + p01 * (1 - fx) * fy + p11 * fx * fy;
        dst[o + c] = c === 3 ? Math.round(v) : Math.round(v);
      }
    }
  }
}

function cubicWeight(t: number, a = -0.5): number {
  const at = Math.abs(t);
  if (at <= 1) return (a + 2) * at * at * at - (a + 3) * at * at + 1;
  if (at < 2) return a * at * at * at - 5 * a * at * at + 8 * a * at - 4 * a;
  return 0;
}

function bicubicRow(
  src: Uint8ClampedArray,
  sw: number,
  sh: number,
  dst: Uint8ClampedArray,
  dw: number,
  y0: number,
  y1: number,
  scale: number,
): void {
  for (let y = y0; y < y1; y++) {
    const sy = (y + 0.5) / scale - 0.5;
    const yInt = Math.floor(sy);
    const fy = sy - yInt;
    for (let x = 0; x < dw; x++) {
      const sx = (x + 0.5) / scale - 0.5;
      const xInt = Math.floor(sx);
      const fx = sx - xInt;
      const o = (y * dw + x) * 4;
      for (let c = 0; c < 4; c++) {
        let v = 0;
        for (let j = -1; j <= 2; j++) {
          const wy = cubicWeight(fy - j + (j <= 0 ? 0 : 0) + (j === 0 || j === 1 ? 0 : 0));
          // Standard Catmull-Rom sampling: weight by distance
          const wj = cubicWeight(Math.abs(fy - j + (j < 1 ? 0 : 0)) - (j === 0 ? fy - 0 : 0) + 0) || wy;
          void wj;
          const yy = yInt + j;
          for (let i = -1; i <= 2; i++) {
            const xx = xInt + i;
            const w = cubicWeight(fx - i) * cubicWeight(fy - j);
            v += srcPixel(src, sw, sh, xx, yy, c) * w;
          }
        }
        dst[o + c] = clamp(Math.round(v), 0, 255);
      }
    }
  }
}

function parseMaskDataUrl(s: string): Uint8Array {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(s.trim());
  if (!m) fail('The painted mask could not be read. Clear the mask and paint it again.');
  const bin = atob(m[1]);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * A mask painted in the editor is smaller than a large picture, so it is scaled to the picture
 * (nearest pixel, the mask stays pure black and white). A mask with a different shape is refused.
 */
function fitMask(mask: DecodedImage, width: number, height: number): DecodedImage {
  if (mask.width === width && mask.height === height) return mask;
  if (Math.abs(mask.width / mask.height - width / height) > 0.02) {
    fail(`The mask is ${mask.width} x ${mask.height} pixels but the picture is ${width} x ${height}. Use a mask with the same shape as the picture.`);
  }
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const sy = Math.min(mask.height - 1, Math.floor((y + 0.5) * mask.height / height));
    for (let x = 0; x < width; x++) {
      const sx = Math.min(mask.width - 1, Math.floor((x + 0.5) * mask.width / width));
      const from = (sy * mask.width + sx) * 4, to = (y * width + x) * 4;
      data[to] = mask.data[from]; data[to + 1] = mask.data[from + 1]; data[to + 2] = mask.data[from + 2]; data[to + 3] = mask.data[from + 3];
    }
  }
  return { width, height, data };
}

function maskIsFilled(mask: DecodedImage, x: number, y: number): boolean {
  const o = (y * mask.width + x) * 4;
  // Filled (remove) where bright OR semi-transparent marker: use luminance>127 or alpha<128 as marked.
  const r = mask.data[o];
  const g = mask.data[o + 1];
  const b = mask.data[o + 2];
  const a = mask.data[o + 3];
  if (a < 128) return true;
  const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
  void lum;
  return (r + g + b) / 3 > 127;
}

// ---------------------------------------------------------------------------
// Text helpers (doc tools)
// ---------------------------------------------------------------------------
function decodeTextWithFallback(buf: ArrayBuffer): { text: string; encoding: string; uncertain: boolean } {
  const bytes = new Uint8Array(buf);
  let start = 0;
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) start = 3;
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes.slice(start)), encoding: start ? 'utf-8 (BOM)' : 'utf-8', uncertain: false };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(bytes.slice(start)), encoding: 'windows-1252 (fallback)', uncertain: true };
  }
}

function looksBinary(text: string): boolean {
  let nul = 0;
  const n = Math.min(text.length, 8192);
  for (let i = 0; i < n; i++) if (text.charCodeAt(i) === 0) nul++;
  return nul > 0;
}

interface TextDoc {
  name: string;
  text: string;
  encoding: string;
  uncertain: boolean;
}

async function loadTextDocs(files: File[]): Promise<{ docs: TextDoc[]; inputBytes: number }> {
  let inputBytes = 0;
  const docs: TextDoc[] = [];
  for (const f of files) {
    inputBytes += f.size;
    if (f.size > MAX_TEXT_BYTES) {
      fail(`LIMIT_EXCEEDED: ${f.name} is ${Math.round(f.size / 1048576)} MB (text tools cap ${MAX_TEXT_BYTES / 1048576} MB per file).`);
    }
    const buf = await f.arrayBuffer();
    const { text, encoding, uncertain } = decodeTextWithFallback(buf);
    if (looksBinary(text.slice(0, 8192))) {
      fail(`UNSUPPORTED_FORMAT: ${f.name} is not a text file. Extract its text first, for example with the DOCX or PDF text tools.`);
    }
    docs.push({ name: f.name, text, encoding, uncertain });
  }
  if (!docs.length) fail('CORRUPTED_FILE: No readable text inputs were provided.');
  return { docs, inputBytes };
}

const STOPWORDS = new Set(
  'a,an,the,and,or,but,if,then,else,when,at,by,for,with,about,into,through,during,before,after,above,below,to,from,up,down,in,out,on,off,over,under,again,further,once,here,there,all,any,both,each,few,more,most,other,some,such,no,nor,not,only,own,same,so,than,too,very,can,will,just,should,now,of,is,are,was,were,be,been,being,have,has,had,having,do,does,did,doing,would,could,ought,i,you,he,she,it,we,they,this,that,these,those,as'.split(','),
);

function splitSentences(text: string): { sentence: string; start: number }[] {
  const out: { sentence: string; start: number }[] = [];
  const re = /[^.!?…\n]+[.!?…]+["”']?|\n{2,}|[^\n]+(?:\n|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const s = m[0].trim().replace(/\s+/g, ' ');
    if (s.length >= 20) out.push({ sentence: s.slice(0, 2000), start: m.index });
    if (out.length > 20000) break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Tool implementations
// ---------------------------------------------------------------------------
async function runUpscale(
  jobId: string,
  buf: ArrayBuffer,
  name: string,
  options: Record<string, string | number | boolean>,
): Promise<OutputFile> {
  const scaleRaw = Number(options.scale ?? 2);
  const scale = scaleRaw === 4 ? 4 : scaleRaw === 2 ? 2 : 0;
  if (!scale) fail('UNSUPPORTED_FORMAT: options.scale must be 2 or 4.');
  const method = String(options.method ?? 'bilinear').toLowerCase();
  const useBicubic = method === 'bicubic' || method === 'catmull-rom';
  if (method !== 'bilinear' && !useBicubic) {
    fail('UNSUPPORTED_FORMAT: options.method must be "bilinear" or "bicubic".');
  }
  progress(jobId, 0.05, 'Decoding PNG (local CPU, no uploads)');
  const src = await decodePng(new Uint8Array(buf));
  const dw = src.width * scale;
  const dh = src.height * scale;
  if (dw * dh > MAX_IMAGE_PIXELS_OUT) {
    fail(`LIMIT_EXCEEDED: ${dw}x${dh} output exceeds ${MAX_IMAGE_PIXELS_OUT} pixels. Use scale 2x or a smaller source.`);
  }
  const dst = new Uint8ClampedArray(dw * dh * 4);
  const label = useBicubic ? 'bicubic' : 'bilinear';
  for (let y0 = 0; y0 < dh; y0 += TILE_ROWS) {
    const y1 = Math.min(dh, y0 + TILE_ROWS);
    if (useBicubic) bicubicRow(src.data, src.width, src.height, dst, dw, y0, y1, scale);
    else bilinearRow(src.data, src.width, src.height, dst, dw, y0, y1, scale);
    progress(jobId, 0.05 + (0.85 * y1) / dh, `Upscaling ${scale}x tiled (${label}) - detail is inferred, not recovered (${y1}/${dh} rows)`);
    await new Promise((r) => setTimeout(r, 0));
  }
  progress(jobId, 0.95, 'Encoding PNG (transparency preserved)');
  const blob = await encodePng({ width: dw, height: dh, data: dst });
  return { name: `${base(name)}-upscaled-${scale}x.png`, blob };
}

async function runObjectRemove(
  jobId: string,
  imageBuf: ArrayBuffer,
  imageName: string,
  maskBytes: Uint8Array | null,
): Promise<OutputFile> {
  if (!maskBytes) fail('Paint over the part you want to remove first, or add a black and white mask PNG as a second file.');
  progress(jobId, 0.05, 'Decoding image + mask (local CPU, no uploads)');
  const [img, sourceMask] = await Promise.all([decodePng(new Uint8Array(imageBuf)), decodePng(maskBytes)]);
  const mask = fitMask(sourceMask, img.width, img.height);
  const w = img.width;
  const h = img.height;
  const out = new Uint8ClampedArray(img.data);
  // slot[i] is -1 for a pixel that is kept, otherwise the position of that pixel in the list of pixels to fill.
  const slot = new Int32Array(w * h).fill(-1);
  let maskedCount = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (maskIsFilled(mask, x, y)) slot[y * w + x] = maskedCount++;
  if (!maskedCount) fail('The mask is empty. Paint over the part you want to remove. In a mask file, that part must be white.');
  if (maskedCount === w * h) fail('The mask covers the whole picture, so there is nothing left to rebuild it from. Mark a smaller part.');
  progress(jobId, 0.15, `Filling ${maskedCount} marked pixels from their surroundings (reconstructed, not recovered)`);
  const pixels = new Int32Array(maskedCount);
  for (let i = 0; i < w * h; i++) if (slot[i] >= 0) pixels[slot[i]] = i;
  // One value per marked pixel and channel (red, green, blue, alpha).
  const value = new Float32Array(maskedCount * 4);

  // Step 1: a first guess. Work inwards from the edge of the marked area, layer by layer.
  // Each pixel takes the average of the neighbours that are already known.
  const known = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) known[i] = slot[i] < 0 ? 1 : 0;
  const read = (i: number, c: number) => (slot[i] < 0 ? out[i * 4 + c] : value[slot[i] * 4 + c]);
  let layer: number[] = [];
  const touchesKnown = (i: number) => {
    const x = i % w;
    return (x > 0 && known[i - 1]) || (x + 1 < w && known[i + 1]) || (i >= w && known[i - w]) || (i + w < w * h && known[i + w]);
  };
  for (let k = 0; k < maskedCount; k++) if (touchesKnown(pixels[k])) layer.push(pixels[k]);
  let placed = 0;
  while (layer.length) {
    for (const i of layer) {
      const x = i % w;
      const around = [x > 0 ? i - 1 : -1, x + 1 < w ? i + 1 : -1, i >= w ? i - w : -1, i + w < w * h ? i + w : -1];
      let n = 0;
      const sum = [0, 0, 0, 0];
      for (const j of around) if (j >= 0 && known[j] === 1) { n++; for (let c = 0; c < 4; c++) sum[c] += read(j, c); }
      for (let c = 0; c < 4; c++) value[slot[i] * 4 + c] = sum[c] / n;
    }
    // Only now do the pixels of this layer count as known, so a layer never feeds on itself.
    for (const i of layer) known[i] = 1;
    placed += layer.length;
    const next: number[] = [];
    for (const i of layer) {
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x + 1 < w ? i + 1 : -1, i >= w ? i - w : -1, i + w < w * h ? i + w : -1]) if (j >= 0 && known[j] === 0) { known[j] = 2; next.push(j); }
    }
    layer = next;
    progress(jobId, 0.15 + 0.3 * (placed / maskedCount), `Filling from the edges inwards (${maskedCount - placed} pixels left)`);
    await new Promise((r) => setTimeout(r, 0));
  }

  // Step 2: smooth the guess. Repeatedly replacing each marked pixel with the average of its four
  // neighbours blends the surrounding colours across the area, so gradients continue through it.
  const sweeps = Math.max(20, Math.min(300, Math.round(120_000_000 / (maskedCount * 4))));
  const relax = 1.7;
  for (let sweep = 0; sweep < sweeps; sweep++) {
    for (let k = 0; k < maskedCount; k++) {
      const i = pixels[k];
      const x = i % w;
      const around = [x > 0 ? i - 1 : -1, x + 1 < w ? i + 1 : -1, i >= w ? i - w : -1, i + w < w * h ? i + w : -1];
      for (let c = 0; c < 4; c++) {
        let n = 0;
        let sum = 0;
        for (const j of around) if (j >= 0) { n++; sum += read(j, c); }
        const at = k * 4 + c;
        value[at] += relax * (sum / n - value[at]);
      }
    }
    if (sweep % 10 === 9) {
      progress(jobId, 0.45 + 0.45 * ((sweep + 1) / sweeps), `Blending the fill (pass ${sweep + 1} of ${sweeps})`);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  for (let k = 0; k < maskedCount; k++) for (let c = 0; c < 4; c++) out[pixels[k] * 4 + c] = Math.round(value[k * 4 + c]);
  progress(jobId, 0.95, 'Encoding PNG (transparency outside mask preserved)');
  const blob = await encodePng({ width: w, height: h, data: out });
  return { name: `${base(imageName)}-object-removed.png`, blob };
}

async function runDocSearch(
  jobId: string,
  docs: TextDoc[],
  options: Record<string, string | number | boolean>,
): Promise<OutputFile> {
  const query = String(options.query ?? '').trim();
  if (!query) fail('Type a search term first.');
  if (query.length > 500) fail('The search term is too long. Keep it under 500 characters.');
  const wholeWord = options.wholeWord === true;
  const wordChar = /[\p{L}\p{N}_]/u;
  const caseSensitive = options.caseSensitive === true;
  const contextChars = Math.min(300, Math.max(0, Number(options.context ?? 80)));
  const hits: { file: string; line: number; column: number; offset: number; excerpt: string }[] = [];
  let filesScanned = 0;
  for (const doc of docs) {
    progress(jobId, 0.05 + (0.8 * filesScanned) / docs.length, `Searching ${doc.name} (cap ${MAX_TEXT_MATCHES} hits)`);
    const hay = caseSensitive ? doc.text : doc.text.toLowerCase();
    const q = caseSensitive ? query : query.toLowerCase();
    // Line offsets for refs.
    const lineStarts: number[] = [0];
    for (let i = 0; i < doc.text.length; i++) if (doc.text[i] === '\n') lineStarts.push(i + 1);
    let from = 0;
    let guard = 0;
    while (hits.length < MAX_TEXT_MATCHES) {
      const at = hay.indexOf(q, from);
      if (at < 0) break;
      if (wholeWord && ((at > 0 && wordChar.test(doc.text[at - 1])) || (at + q.length < doc.text.length && wordChar.test(doc.text[at + q.length])))) {
        from = at + 1;
        continue;
      }
      // binary-search line number
      let lo = 0;
      let hi = lineStarts.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (lineStarts[mid] <= at) lo = mid;
        else hi = mid - 1;
      }
      const excerpt = doc.text.slice(Math.max(0, at - contextChars), Math.min(doc.text.length, at + q.length + contextChars)).replace(/\s+/g, ' ').slice(0, 600);
      hits.push({ file: doc.name, line: lo + 1, column: at - lineStarts[lo] + 1, offset: at, excerpt });
      from = at + Math.max(1, q.length);
      if (++guard > MAX_TEXT_MATCHES + 10) break;
    }
    filesScanned++;
    await new Promise((r) => setTimeout(r, 0));
  }
  const capped = hits.length >= MAX_TEXT_MATCHES;
  const report = {
    tool: 'ai-doc-search',
    query,
    caseSensitive,
    wholeWord,
    filesScanned: docs.map((d) => ({ file: d.name, encoding: d.encoding, uncertain: d.uncertain })),
    matchCount: hits.length,
    cappedAt: capped ? MAX_TEXT_MATCHES : null,
    capNote: capped ? `Results capped at ${MAX_TEXT_MATCHES} hits for interactivity. Refine the query.` : 'All matches shown.',
    localOnly: true,
    hits,
  };
  progress(jobId, 0.95, 'Writing search report');
  return { name: `${base(docs[0].name)}-search.json`, blob: new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }) };
}

async function runDocSummarize(
  jobId: string,
  docs: TextDoc[],
  options: Record<string, string | number | boolean>,
): Promise<OutputFile> {
  const topN = Math.min(20, Math.max(1, Number(options.sentences ?? 5) || 5));
  progress(jobId, 0.05, 'Splitting sentences (extractive only, no generation)');
  const all: { file: string; index: number; offset: number; sentence: string }[] = [];
  for (const doc of docs) {
    const parts = splitSentences(doc.text);
    parts.forEach((p, i) => all.push({ file: doc.name, index: i, offset: p.start, sentence: p.sentence }));
    progress(jobId, 0.2, `Scoring ${parts.length} sentences in ${doc.name}`);
    await new Promise((r) => setTimeout(r, 0));
  }
  if (!all.length) fail('No full sentences were found. The text may be too short, or it may not be written in sentences.');
  // Word frequencies (skip stopwords).
  const freq = new Map<string, number>();
  const wordsOf = (s: string): string[] =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOPWORDS.has(w));
  for (const s of all) for (const w of wordsOf(s.sentence)) freq.set(w, (freq.get(w) ?? 0) + 1);
  const scored = all.map((s) => {
    const words = wordsOf(s.sentence);
    let score = 0;
    for (const w of words) score += freq.get(w) ?? 0;
    const lenPenalty = words.length > 40 ? 0.7 : words.length < 6 ? 0.6 : 1;
    return { ...s, wordCount: words.length, score: (words.length ? score / Math.sqrt(words.length) : 0) * lenPenalty };
  });
  scored.sort((a, b) => b.score - a.score);
  const picked = scored.slice(0, Math.min(topN, scored.length));
  // Keep source order for readability.
  picked.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.offset - b.offset));
  const lines: string[] = [];
  lines.push(`# Extractive summary (local, top ${picked.length})`);
  lines.push('');
  lines.push('> Uncertainty notice: extractive selection only. Key context may be missing; verify against the sources below. No new wording was generated.');
  lines.push('');
  picked.forEach((p, i) => {
    lines.push(`${i + 1}. ${p.sentence}`);
    lines.push(`   - source: ${p.file} sentence #${p.index + 1} (char ${p.offset}, ${p.wordCount} words, score ${p.score.toFixed(1)})`);
  });
  lines.push('');
  lines.push('Sources:');
  for (const d of docs) lines.push(`- ${d.name} (${d.encoding}${d.uncertain ? ', encoding uncertain' : ''})`);
  lines.push('');
  lines.push('_Engine: ai-local extractive (word-frequency). No downloads, no uploads._');
  progress(jobId, 0.95, 'Writing summary');
  return { name: `${base(docs[0].name)}-summary.md`, blob: new Blob([lines.join('\n')], { type: 'text/markdown' }) };
}

const CLASSIFY_RULES: { label: string; terms: string[] }[] = [
  { label: 'invoice', terms: ['invoice', 'invoice number', 'billed to', 'due date', 'amount due', 'payment terms', 'po number'] },
  { label: 'receipt', terms: ['receipt', 'total paid', 'change due', 'cashier', 'thank you for shopping'] },
  { label: 'resume', terms: ['resume', 'curriculum vitae', 'work experience', 'education', 'skills', 'references'] },
  { label: 'contract', terms: ['agreement', 'hereby', 'indemnify', 'governing law', 'termination', 'party a', 'witnesseth'] },
  { label: 'email', terms: ['subject:', 'from:', 'to:', 'cc:', 'best regards', 'forwarded message'] },
  { label: 'code', terms: ['function', 'const ', 'import ', 'export ', 'class ', 'def ', 'return', 'nullptr', '#include'] },
  { label: 'financial-report', terms: ['revenue', 'ebitda', 'gross margin', 'balance sheet', 'cash flow', 'fiscal year'] },
  { label: 'medical', terms: ['patient', 'diagnosis', 'dosage', 'symptoms', 'prescription', 'clinical'] },
  { label: 'academic-paper', terms: ['abstract', 'methodology', 'references', 'et al', 'hypothesis', 'conclusion', 'figure 1'] },
  { label: 'manual', terms: ['step 1', 'troubleshooting', 'warning:', 'caution:', 'installation', 'user guide'] },
  { label: 'form', terms: ['first name', 'last name', 'date of birth', 'signature', 'check all that apply', 'please print'] },
];

async function runDocClassify(jobId: string, docs: TextDoc[]): Promise<OutputFile> {
  progress(jobId, 0.1, 'Matching keyword rules (rule-based, not ML)');
  const combined = docs.map((d) => d.text).join('\n');
  if (combined.length > MAX_TEXT_BYTES * 2) fail('LIMIT_EXCEEDED: Combined text too large for local classification.');
  const lower = combined.toLowerCase();
  const results = CLASSIFY_RULES.map((rule) => {
    const matched = rule.terms.filter((t) => lower.includes(t));
    const coverage = matched.length / rule.terms.length;
    const confidence = matched.length === 0 ? 0 : Math.min(0.95, 0.2 + coverage * 0.8 + Math.min(0.15, matched.length * 0.02));
    return { label: rule.label, matchedTerms: matched, hitCount: matched.length, confidence: Math.round(confidence * 100) / 100 };
  })
    .filter((r) => r.hitCount > 0)
    .sort((a, b) => b.hitCount - a.hitCount || b.confidence - a.confidence)
    .slice(0, 5);
  progress(jobId, 0.9, 'Writing classification');
  const report = {
    tool: 'ai-doc-classify',
    method: 'keyword rules only (not machine learning)',
    files: docs.map((d) => d.name),
    labels: results.length ? results : [{ label: 'unknown', matchedTerms: [] as string[], hitCount: 0, confidence: 0 }],
    notice: results.length
      ? 'Rule-based hint only. Verify manually; short or mixed documents misclassify easily.'
      : 'No rule matched. Document type unknown to the local rule set.',
    localOnly: true,
  };
  return { name: `${base(docs[0].name)}-classification.json`, blob: new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }) };
}

// ---------------------------------------------------------------------------
// Entry point (mirrors doc.worker.ts protocol)
// ---------------------------------------------------------------------------
self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  const { job } = data;
  const started = performance.now();
  const files: OutputFile[] = [];
  try {
    const totalBytes = job.inputs.reduce((n, f) => n + f.size, 0);
    if (totalBytes > MAX_INPUT_BYTES) {
      fail(`LIMIT_EXCEEDED: Inputs total ${Math.round(totalBytes / 1048576)} MB (limit 256 MB for local AI tools).`);
    }
    const o = job.options ?? {};
    const toolId = job.toolId;
    let inputBytes = totalBytes;

    if (toolId === 'ai-upscale') {
      const first = job.inputs[0];
      if (!first) fail('CORRUPTED_FILE: ai-upscale needs one PNG image input.');
      if (!/\.png$/i.test(first.name)) {
        fail('UNSUPPORTED_FORMAT: Upscale Image works with PNG pictures. Convert the file to PNG with Image Converter and try again.');
      }
      const buf = await first.arrayBuffer();
      files.push(await runUpscale(job.id, buf, first.name, o));
    } else if (toolId === 'ai-object-remove') {
      const first = job.inputs[0];
      if (!first) fail('CORRUPTED_FILE: ai-object-remove needs an image plus a mask.');
      if (job.inputs.length > 2) fail('Select one picture, and at most one mask picture as the second file.');
      const imageBuf = await first.arrayBuffer();
      let maskBytes: Uint8Array | null = null;
      if (job.inputs[1]) {
        maskBytes = new Uint8Array(await job.inputs[1].arrayBuffer());
      } else if (typeof o.maskDataUrl === 'string' && o.maskDataUrl) {
        maskBytes = parseMaskDataUrl(o.maskDataUrl);
      }
      files.push(await runObjectRemove(job.id, imageBuf, first.name, maskBytes));
    } else if (toolId === 'ai-doc-search' || toolId === 'ai-doc-summarize' || toolId === 'ai-doc-classify') {
      if (!job.inputs.length) fail('CORRUPTED_FILE: Provide at least one text file input.');
      const { docs, inputBytes: counted } = await loadTextDocs(job.inputs);
      inputBytes = counted;
      if (toolId === 'ai-doc-search') files.push(await runDocSearch(job.id, docs, o));
      else if (toolId === 'ai-doc-summarize') files.push(await runDocSummarize(job.id, docs, o));
      else files.push(await runDocClassify(job.id, docs));
    } else {
      fail(`UNSUPPORTED_FORMAT: Unknown ai-local tool "${toolId}". Supported: ai-upscale, ai-object-remove, ai-doc-search, ai-doc-summarize, ai-doc-classify.`);
    }

    self.postMessage({
      type: 'result',
      jobId: job.id,
      result: {
        files,
        inputBytes,
        outputBytes: files.reduce((n, f) => n + f.blob.size, 0),
        processingTimeMs: performance.now() - started,
        engineUsed: toolId === 'ai-upscale' ? 'Interpolation on your device (no model)' : toolId === 'ai-object-remove' ? 'Fill from surrounding pixels on your device (no model)' : 'Text rules on your device (no model)',
      },
    });
  } catch (e) {
    self.postMessage({ type: 'error', jobId: job.id, error: e instanceof Error ? e.message : 'Processing failed.' });
  }
};
