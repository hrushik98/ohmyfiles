import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { fail } from './qpdf-tools';

type Options = Record<string, string | number | boolean>;

/**
 * Places text on a page as the reader sees it. Positions are measured from the bottom-left corner of the visible
 * (crop) box after the page's /Rotate is applied, and angles are counterclockwise on screen.
 */
function frame(page: PDFPage) {
  const box = page.getCropBox();
  const rotation = ((page.getRotation().angle % 360) + 360) % 360;
  const sideways = rotation === 90 || rotation === 270;
  const width = sideways ? box.height : box.width;
  const height = sideways ? box.width : box.height;
  const toPage = (vx: number, vy: number) =>
    rotation === 90 ? { x: box.x + box.width - vy, y: box.y + vx }
    : rotation === 180 ? { x: box.x + box.width - vx, y: box.y + box.height - vy }
    : rotation === 270 ? { x: box.x + vy, y: box.y + box.height - vx }
    : { x: box.x + vx, y: box.y + vy };
  return {
    width, height,
    draw(text: string, font: PDFFont, size: number, vx: number, vy: number, angle: number, extra: { opacity?: number; color?: ReturnType<typeof rgb> } = {}) {
      const at = toPage(vx, vy);
      page.drawText(text, { ...at, size, font, rotate: degrees(angle + rotation), color: extra.color ?? rgb(0, 0, 0), opacity: extra.opacity });
    },
  };
}

/** Standard PDF fonts only cover Western European characters; say so instead of failing deep inside pdf-lib. */
function measure(font: PDFFont, text: string, size: number, what: string) {
  try { return font.widthOfTextAtSize(text, size); } catch {
    const bad = [...text].find(ch => { try { font.encodeText(ch); return false; } catch { return true; } });
    return fail('PROCESSING_FAILED', `The ${what} can only use Latin letters, digits and common punctuation${bad ? `, and "${bad}" is not one of them` : ''}.`);
  }
}

async function open(input: Uint8Array) {
  // pdf-lib cannot edit encrypted files and logs parse warnings while finding that out, so check the trailer first (at the end, or near the start in linearized files).
  const ends = new TextDecoder('latin1').decode(input.subarray(0, 65536)) + new TextDecoder('latin1').decode(input.subarray(Math.max(0, input.length - 65536)));
  if (/\/Encrypt\s*\d+\s+\d+\s+R/.test(ends)) fail('PASSWORD_REQUIRED', 'This PDF is password protected or has editing restrictions. Remove them with Unlock PDF first (no password is needed for restrictions only).');
  const doc = await PDFDocument.load(input);
  return { doc, font: await doc.embedFont(StandardFonts.Helvetica) };
}

export async function addPageNumbers(input: Uint8Array, options: Options): Promise<Uint8Array> {
  const { doc, font } = await open(input);
  const format = String(options.format ?? '').trim();
  if (!format) fail('PROCESSING_FAILED', 'Enter a page number format, for example Page {n} of {total}.');
  if (!format.includes('{n}')) fail('PROCESSING_FAILED', 'The format needs {n} where the page number goes, for example Page {n} of {total}.');
  const size = Math.min(72, Math.max(6, Number(options.size) || 12));
  const [vertical, horizontal] = String(options.position || 'bottom-center').split('-');
  const pages = doc.getPages();
  pages.forEach((page, i) => {
    const text = format.replaceAll('{n}', String(i + 1)).replaceAll('{total}', String(pages.length));
    const view = frame(page);
    const width = measure(font, text, size, 'page number format');
    // Margins grow with the page so numbers sit where a printer would put them, and never closer than one line height.
    const margin = Math.max(size * 1.5, Math.min(view.width, view.height) * 0.05);
    const x = horizontal === 'left' ? margin : horizontal === 'right' ? view.width - margin - width : (view.width - width) / 2;
    const y = vertical === 'top' ? view.height - margin - size * 0.72 : margin;
    view.draw(text, font, size, x, y, 0);
  });
  return doc.save();
}

export async function addWatermark(input: Uint8Array, options: Options): Promise<Uint8Array> {
  const { doc, font } = await open(input);
  const text = String(options.watermarkText ?? '').trim();
  if (!text) fail('PROCESSING_FAILED', 'Enter the watermark text.');
  const opacity = Math.min(100, Math.max(1, Number(options.opacity) || 30)) / 100;
  const angle = Number(options.angle) || 0;
  const radians = angle * Math.PI / 180;
  const unit = measure(font, text, 1, 'watermark text');
  for (const page of doc.getPages()) {
    const view = frame(page);
    // Largest size whose text box, turned by the angle, stays inside 80% of the page.
    const fit = (w: number, h: number) => Math.min(w * 0.8 / (unit * Math.abs(Math.cos(radians)) + 0.72 * Math.abs(Math.sin(radians))), h * 0.8 / (unit * Math.abs(Math.sin(radians)) + 0.72 * Math.abs(Math.cos(radians))));
    const size = Math.min(fit(view.width, view.height), view.height * 0.25);
    const width = unit * size;
    const capHeight = size * 0.72;
    // Start the baseline so the centre of the text box lands on the centre of the page.
    const x = view.width / 2 - Math.cos(radians) * width / 2 + Math.sin(radians) * capHeight / 2;
    const y = view.height / 2 - Math.sin(radians) * width / 2 - Math.cos(radians) * capHeight / 2;
    view.draw(text, font, size, x, y, angle, { opacity, color: rgb(0.5, 0.5, 0.5) });
  }
  return doc.save();
}
