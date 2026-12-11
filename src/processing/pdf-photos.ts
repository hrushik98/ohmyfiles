// Strong compression for photos that are already JPEG. qpdf copies JPEG data as it is, so a report with
// camera photos would stay the same size; here oversized photos are scaled down and every photo is re-encoded.
import { PDFDocument, PDFName, PDFNumber, PDFRawStream, type PDFDict } from 'pdf-lib';
import { findJpegImages } from './pdf-fit';

/** Longest side a photo keeps: about 200 DPI along the long side of an A4 page. */
export const PHOTO_MAX_SIDE = 2400;
const PHOTO_QUALITY = 0.8;
/** A photo is replaced only when it gets at least this much smaller, so already lean JPEGs are not degraded for nothing. */
const MIN_SAVING = 0.1;

const name = (value: string) => PDFName.of(value);

/** Scales embedded RGB and gray JPEG photos to at most PHOTO_MAX_SIDE pixels and re-encodes them. Returns the input unchanged when nothing got smaller. */
export async function shrinkPhotos(input: Uint8Array): Promise<{ bytes: Uint8Array; count: number }> {
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return { bytes: input, count: 0 };
  const doc = await PDFDocument.load(input, { updateMetadata: false });
  let count = 0;
  for (const image of findJpegImages(doc)) {
    const stream = doc.context.lookup(image.ref) as PDFRawStream;
    let bitmap: ImageBitmap;
    try { bitmap = await createImageBitmap(new Blob([stream.contents as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' })); } catch { continue; }
    // PDF ignores EXIF orientation; a decoder that applied it would hand back a turned picture, so leave such a photo alone.
    if (bitmap.width !== image.width || bitmap.height !== image.height) { bitmap.close(); continue; }
    const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(image.width, image.height));
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const encoded = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: PHOTO_QUALITY })).arrayBuffer());
    if (encoded.length > stream.contents.length * (1 - MIN_SAVING)) continue;
    const dict = stream.dict as PDFDict;
    dict.set(name('Width'), PDFNumber.of(width));
    dict.set(name('Height'), PDFNumber.of(height));
    dict.set(name('ColorSpace'), name('DeviceRGB'));
    dict.set(name('BitsPerComponent'), PDFNumber.of(8));
    dict.set(name('Filter'), name('DCTDecode'));
    dict.delete(name('DecodeParms'));
    doc.context.assign(image.ref, PDFRawStream.of(dict, encoded));
    count++;
  }
  if (!count) return { bytes: input, count };
  return { bytes: await doc.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false }), count };
}
