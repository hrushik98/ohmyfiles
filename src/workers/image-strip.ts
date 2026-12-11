// Removes metadata from JPEG, PNG and WebP files without re-encoding the picture.
// Each format is a list of labelled blocks. The blocks that hold the picture and the ones a viewer needs to show it
// correctly (colour profile, transparency, animation) are copied byte for byte. Everything else is left out:
// EXIF, GPS, XMP, IPTC, comments, thumbnails, vendor blocks and anything stored after the end of the picture.
// Every function returns null when the file is not laid out as expected, so the caller can re-encode instead.
import { PNG_SIGNATURE } from './image-png';

const ascii = (bytes: Uint8Array, start: number, length: number) => String.fromCharCode(...bytes.subarray(start, start + length));
function join(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { out.set(part, offset); offset += part.length; }
  return out;
}

/** The Orientation tag (1 to 8) of a TIFF block as used by EXIF, or 1 when there is none. */
function tiffOrientation(tiff: Uint8Array): number {
  if (tiff.length < 14) return 1;
  const little = tiff[0] === 0x49 && tiff[1] === 0x49;
  if (!little && !(tiff[0] === 0x4d && tiff[1] === 0x4d)) return 1;
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const directory = view.getUint32(4, little);
  if (directory + 2 > tiff.length) return 1;
  const entries = view.getUint16(directory, little);
  for (let i = 0; i < entries; i++) {
    const entry = directory + 2 + i * 12;
    if (entry + 12 > tiff.length) break;
    if (view.getUint16(entry, little) === 0x0112) { const value = view.getUint16(entry + 8, little); return value >= 1 && value <= 8 ? value : 1; }
  }
  return 1;
}

/** An EXIF block that holds the Orientation tag and nothing else. */
function orientationSegment(orientation: number): Uint8Array {
  return new Uint8Array([
    0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, // APP1, length 34, "Exif\0\0"
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, // little-endian TIFF, first directory at offset 8
    0x01, 0x00, 0x12, 0x01, 0x03, 0x00, 0x01, 0x00, 0x00, 0x00, orientation, 0x00, 0x00, 0x00, // one entry: Orientation, SHORT, count 1
    0x00, 0x00, 0x00, 0x00, // no further directory
  ]);
}

/**
 * JPEG: keeps the compressed picture, its tables, the JFIF header, the ICC colour profile and Adobe's colour marker.
 * A photo stored sideways keeps a tiny EXIF block with only its Orientation tag, so it still displays upright.
 */
export function stripJpeg(bytes: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const kept: Uint8Array[] = [];
  let orientation = 1, position = 2;
  for (;;) {
    if (position + 2 > bytes.length || bytes[position] !== 0xff) return null;
    // Markers may be preceded by any number of 0xFF fill bytes.
    while (bytes[position + 1] === 0xff) { position++; if (position + 2 > bytes.length) return null; }
    const marker = bytes[position + 1];
    if (marker === 0xd9) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { kept.push(bytes.subarray(position, position + 2)); position += 2; continue; }
    if (position + 4 > bytes.length) return null;
    const length = (bytes[position + 2] << 8) | bytes[position + 3];
    let end = position + 2 + length;
    if (length < 2 || end > bytes.length) return null;
    const starts = (label: string) => length >= 2 + label.length && ascii(bytes, position + 4, label.length) === label;
    if (marker === 0xda) {
      // Start of scan: the compressed data runs until the next marker that is not a restart marker or an escaped 0xFF.
      while (end < bytes.length && !(bytes[end] === 0xff && bytes[end + 1] !== 0x00 && bytes[end + 1] !== 0xff && !(bytes[end + 1] >= 0xd0 && bytes[end + 1] <= 0xd7))) end++;
      kept.push(bytes.subarray(position, end));
    } else {
      const application = marker >= 0xe0 && marker <= 0xef, comment = marker === 0xfe;
      if (marker === 0xe1 && starts('Exif\0\0')) orientation = tiffOrientation(bytes.subarray(position + 10, end));
      // Of the application blocks only three matter for display. Tables and frame headers are always kept.
      const keep = marker === 0xe0 ? starts('JFIF\0') : marker === 0xe2 ? starts('ICC_PROFILE\0') : marker === 0xee ? starts('Adobe') : !application && !comment;
      if (keep) kept.push(bytes.subarray(position, end));
    }
    position = end;
  }
  if (orientation !== 1) {
    const first = kept[0];
    kept.splice(first && first[1] === 0xe0 ? 1 : 0, 0, orientationSegment(orientation));
  }
  return join([bytes.subarray(0, 2), ...kept, new Uint8Array([0xff, 0xd9])]);
}

/** PNG chunks a viewer needs: the picture, its palette and transparency, colour information, pixel density and animation frames. */
const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'cICP', 'sBIT', 'bKGD', 'pHYs', 'acTL', 'fcTL', 'fdAT']);

/** PNG: drops text chunks, EXIF, the modification time and unknown chunks. A picture with an EXIF rotation is left to the re-encoder. */
export function stripPng(bytes: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (bytes.length < 8 || PNG_SIGNATURE.some((value, i) => bytes[i] !== value)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kept: Uint8Array[] = [bytes.subarray(0, 8)];
  for (let position = 8; ;) {
    if (position + 12 > bytes.length) return null;
    const end = position + 12 + view.getUint32(position);
    if (end > bytes.length) return null;
    const type = ascii(bytes, position + 4, 4);
    if (type === 'eXIf' && tiffOrientation(bytes.subarray(position + 8, end - 4)) !== 1) return null;
    if (PNG_KEEP.has(type)) kept.push(bytes.subarray(position, end));
    position = end;
    if (type === 'IEND') break;
  }
  return join(kept);
}

/** WebP chunks a viewer needs: the picture, its alpha channel, the colour profile and animation frames. */
const WEBP_KEEP = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ICCP', 'ANIM', 'ANMF']);

/** WebP: drops the EXIF and XMP chunks and unknown chunks. A picture with an EXIF rotation is left to the re-encoder. */
export function stripWebp(bytes: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (bytes.length < 12 || ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WEBP') return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fileEnd = Math.min(bytes.length, 8 + view.getUint32(4, true));
  const kept: Uint8Array[] = [];
  for (let position = 12; position < fileEnd;) {
    if (position + 8 > fileEnd) return null;
    const size = view.getUint32(position + 4, true);
    // Chunks are padded to an even length.
    const end = position + 8 + size + (size & 1);
    if (position + 8 + size > fileEnd) return null;
    const type = ascii(bytes, position, 4);
    if (type === 'EXIF') {
      // Some writers put "Exif\0\0" in front of the TIFF block.
      const start = position + 8 + (ascii(bytes, position + 8, 4) === 'Exif' ? 6 : 0);
      if (tiffOrientation(bytes.subarray(start, position + 8 + size)) !== 1) return null;
    }
    if (WEBP_KEEP.has(type)) {
      const chunk = end <= bytes.length ? bytes.slice(position, end) : join([bytes.subarray(position, position + 8 + size), new Uint8Array(1)]);
      // The extended header lists what the file contains: clear the EXIF (0x08) and XMP (0x04) flags.
      if (type === 'VP8X') chunk[8] &= ~0x0c;
      kept.push(chunk);
    }
    position = end;
  }
  if (!kept.length) return null;
  const header = new Uint8Array(12);
  header.set(bytes.subarray(0, 12));
  new DataView(header.buffer).setUint32(4, 4 + kept.reduce((sum, chunk) => sum + chunk.length, 0), true);
  return join([header, ...kept]);
}

/** A metadata-free copy with the picture data untouched, or null when the file is not a JPEG, PNG or WebP this code can take apart. */
export function stripMetadataLossless(bytes: Uint8Array): { bytes: Uint8Array<ArrayBuffer>; extension: 'jpg' | 'png' | 'webp'; mime: string } | null {
  const jpeg = stripJpeg(bytes);
  if (jpeg) return { bytes: jpeg, extension: 'jpg', mime: 'image/jpeg' };
  const png = stripPng(bytes);
  if (png) return { bytes: png, extension: 'png', mime: 'image/png' };
  const webp = stripWebp(bytes);
  if (webp) return { bytes: webp, extension: 'webp', mime: 'image/webp' };
  return null;
}
