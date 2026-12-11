// PDF editing tools: merge, split, rotate, crop, blank pages, text and image stamps, signatures,
// headers and footers, flattening, export copies, images to PDF and compress to a size.
// Runs inside the PDF worker. Positions are given the way people see the page: from its top-left corner,
// in points (72 per inch), on the visible (crop) box and with the page's /Rotate applied.
import {
  BlendMode, LineCapStyle, PDFArray, PDFBool, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFObjectCopier, PDFPage, PDFPageLeaf, PDFRef, PDFStream, PDFString, StandardFonts, cmyk, degrees, grayscale, rgb,
  clip, concatTransformationMatrix, drawObject, endPath, popGraphicsState, pushGraphicsState, rectangle,
  type PDFFont, type PDFImage, type PDFObject, type RGB,
} from 'pdf-lib';
import type { FileJob, OutputFile } from '../processing/types';
import { fitPdfToSize, type FitResult } from '../processing/pdf-fit';
import { openRenderer } from './pdf-render';
import { ENCRYPTED_MESSAGE, fail, isEncryptedPdf } from '../processing/pdf-errors';

export const PDF_EDIT_TOOLS = new Set([
  'pdf-merge', 'pdf-split', 'pdf-rotate', 'pdf-compress-size', 'pdf-sign', 'pdf-flatten', 'pdf-crop',
  'pdf-from-images', 'pdf-add-blank-pages', 'pdf-annotate', 'pdf-headers-footers', 'pdf-export-options',
]);

type Progress = (value: number | null, stage: string) => void;
export interface EditResult { files: OutputFile[]; engineUsed?: string; }

const MM = 72 / 25.4;
const SIGN_MARGIN = 36;
const HEADER_MARGIN = 28;
const MAX_RENDER_PAGES = 200;
const MAX_RENDER_PIXELS = 12_000_000;

export async function runPdfEditTool(job: FileJob, progress: Progress): Promise<EditResult> {
  switch (job.toolId) {
    case 'pdf-merge': return merge(job, progress);
    case 'pdf-split': return split(job);
    case 'pdf-rotate': return rotate(job);
    case 'pdf-compress-size': return compressToSize(job, progress);
    case 'pdf-sign': return sign(job);
    case 'pdf-flatten': return flatten(job, '-flattened');
    case 'pdf-crop': return crop(job);
    case 'pdf-from-images': return imagesToPdf(job, progress);
    case 'pdf-add-blank-pages': return addBlankPages(job, progress);
    case 'pdf-annotate': return annotate(job);
    case 'pdf-headers-footers': return headersAndFooters(job);
    case 'pdf-export-options': return exportCopy(job, progress);
    default: throw new Error(`Unknown PDF editing tool ${job.toolId}.`);
  }
}

/** Zero-based page indices for ranges such as "1-3, 6, 9-12", in the order given. Blank means every page. */
export function pageRanges(value: string, count: number) {
  if (!value.trim()) return Array.from({ length: count }, (_, i) => i);
  const selected: number[] = [];
  for (const part of value.split(',')) {
    const match = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(part);
    if (!match) fail('INVALID_OPTIONS', 'Enter page ranges such as 1-3, 6, 9-12.');
    const start = Number(match[1]);
    const end = Number(match[2] || match[1]);
    if (end < start) fail('INVALID_OPTIONS', `Write each range from low to high, such as ${end}-${start}.`);
    if (start < 1 || end > count) fail('INVALID_OPTIONS', `Page ranges must be between 1 and ${count}.`);
    for (let n = start; n <= end; n++) if (!selected.includes(n - 1)) selected.push(n - 1);
  }
  return selected;
}

// ---- options and files ----

const stem = (name: string) => name.replace(/\.[^.]+$/, '');
const pdfFile = (name: string, bytes: Uint8Array): OutputFile => ({ name, blob: new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }) });
const text = (job: FileJob, key: string, fallback = '') => job.options[key] === undefined ? fallback : String(job.options[key]);
function number(job: FileJob, key: string, fallback: number) {
  const value = job.options[key];
  const parsed = typeof value === 'number' ? value : Number(value);
  return value === undefined || value === '' || !Number.isFinite(parsed) ? fallback : parsed;
}
async function load(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (isEncryptedPdf(bytes)) fail('PASSWORD_REQUIRED', `${file.name} is password protected or has editing restrictions. Remove them with Unlock PDF first (no password is needed for restrictions only).`);
  return PDFDocument.load(bytes);
}
function dataUrlBytes(url: string) { return Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), c => c.charCodeAt(0)); }
const isPng = (b: Uint8Array) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
const isJpeg = (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
async function embedImageBytes(doc: PDFDocument, bytes: Uint8Array) {
  if (isPng(bytes)) return doc.embedPng(bytes);
  if (isJpeg(bytes)) return doc.embedJpg(bytes);
  fail('UNSUPPORTED_FORMAT', 'The image must be a PNG or JPG.');
}
function hexColor(value: string): RGB {
  const match = /^#?([0-9a-f]{6})$/i.exec(value.trim());
  const n = match ? parseInt(match[1], 16) : 0xffffff;
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

/** Text in the built-in Helvetica font, which covers Western European characters only. */
function checkText(font: PDFFont, value: string) {
  const missing = [...new Set([...value].filter(char => { try { font.encodeText(char); return false; } catch { return true; } }))];
  if (missing.length) fail('INVALID_OPTIONS', `The built-in font cannot show ${missing.slice(0, 5).join(' ')}. Use Latin letters, numbers and common punctuation.`);
}

// ---- page geometry ----

interface Frame { x0: number; y0: number; w: number; h: number; rotation: number; width: number; height: number; }
/** The visible box of a page and how it is turned on screen. width and height are as seen. */
function frameOf(page: PDFPage): Frame {
  const box = page.getCropBox();
  const rotation = ((Math.round(page.getRotation().angle / 90) * 90) % 360 + 360) % 360;
  const turned = rotation === 90 || rotation === 270;
  return { x0: box.x, y0: box.y, w: box.width, h: box.height, rotation, width: turned ? box.height : box.width, height: turned ? box.width : box.height };
}
/** PDF user space point for a point measured from the top-left of the page as seen. */
function toPdf(f: Frame, u: number, v: number) {
  switch (f.rotation) {
    case 90: return { x: f.x0 + v, y: f.y0 + u };
    case 180: return { x: f.x0 + f.w - u, y: f.y0 + v };
    case 270: return { x: f.x0 + f.w - v, y: f.y0 + f.h - u };
    default: return { x: f.x0 + u, y: f.y0 + f.h - v };
  }
}
/** pdf-lib anchor (bottom-left corner plus rotation) for an upright box whose top-left is at (u, v) as seen. */
function anchor(f: Frame, u: number, v: number, boxHeight: number) {
  return { ...toPdf(f, u, v + boxHeight), rotate: degrees(f.rotation) };
}
function drawLine(page: PDFPage, f: Frame, value: string, font: PDFFont, size: number, u: number, baseline: number) {
  page.drawText(value, { ...anchor(f, u, baseline, 0), size, font, color: rgb(0, 0, 0) });
}
function checkInside(f: Frame, u: number, v: number, pageNumber: number) {
  if (u < 0 || v < 0 || u >= f.width || v >= f.height) fail('INVALID_OPTIONS', `That position is outside page ${pageNumber}, which is ${Math.round(f.width)} by ${Math.round(f.height)} pt.`);
}

// ---- tools ----

async function merge(job: FileJob, progress: Progress): Promise<EditResult> {
  if (job.inputs.length < 2) fail('INVALID_OPTIONS', 'Select at least two PDFs to merge.');
  const out = await PDFDocument.create();
  const form = new MergedForm(out);
  for (let i = 0; i < job.inputs.length; i++) {
    progress(i / job.inputs.length, `Reading document ${i + 1} of ${job.inputs.length}`);
    const doc = await load(job.inputs[i]);
    // One copier per document, so pages, widgets and fields that point at each other stay connected in the copy.
    const copier = PDFObjectCopier.for(doc.context, out.context);
    for (const page of doc.getPages()) {
      // Copied by reference, so a widget's /P link to its page lands on the copied page, not on a stray duplicate.
      const ref = copier.copy(page.ref) as PDFRef;
      out.addPage(PDFPage.of(out.context.lookup(ref) as PDFPageLeaf, ref, out));
    }
    form.add(doc, copier);
  }
  form.write();
  progress(null, 'Writing merged document');
  return { files: [pdfFile(`${stem(job.inputs[0].name)}-merged.pdf`, await out.save())] };
}

/**
 * The fillable fields of every merged document. Copying pages brings their widgets along but not the form that
 * makes them fields, so the field trees are copied with the same copier and gathered into one AcroForm.
 * A field name that is already taken gets a number, because fields that share a name share their value.
 */
class MergedForm {
  private fields: PDFRef[] = [];
  private names = new Set<string>();
  private resources = new Map<string, PDFDict>();
  private needAppearances = false;
  constructor(private out: PDFDocument) {}

  add(doc: PDFDocument, copier: PDFObjectCopier) {
    const acroForm = doc.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
    const fields = acroForm?.lookupMaybe(PDFName.of('Fields'), PDFArray);
    if (!acroForm || !fields) return;
    const defaultAppearance = acroForm.get(PDFName.of('DA'));
    for (let i = 0; i < fields.size(); i++) {
      const raw = fields.get(i);
      if (!(raw instanceof PDFRef)) continue;
      const ref = copier.copy(raw) as PDFRef;
      const field = this.out.context.lookup(ref, PDFDict);
      const title = field.lookup(PDFName.of('T'));
      if (title instanceof PDFString || title instanceof PDFHexString) {
        const base = title.decodeText();
        let name = base;
        for (let n = 2; this.names.has(name); n++) name = `${base} (${n})`;
        if (name !== base) field.set(PDFName.of('T'), PDFHexString.fromText(name));
        this.names.add(name);
      }
      // Fields without their own default appearance use the form's, which differs between documents.
      if (defaultAppearance && !field.has(PDFName.of('DA'))) field.set(PDFName.of('DA'), copier.copy(defaultAppearance));
      this.fields.push(ref);
    }
    const resources = acroForm.get(PDFName.of('DR'));
    if (resources) {
      const copied = this.out.context.lookup(copier.copy(resources), PDFDict);
      for (const [category, value] of copied.entries()) {
        const entries = this.out.context.lookup(value);
        if (!(entries instanceof PDFDict)) continue;
        const merged = this.resources.get(category.asString()) ?? this.out.context.obj({});
        for (const [key, item] of entries.entries()) if (!merged.has(key)) merged.set(key, item);
        this.resources.set(category.asString(), merged);
      }
    }
    if (acroForm.lookup(PDFName.of('NeedAppearances')) === PDFBool.True) this.needAppearances = true;
  }

  write() {
    if (!this.fields.length) return;
    const acroForm = this.out.context.obj({ Fields: this.fields });
    if (this.resources.size) acroForm.set(PDFName.of('DR'), this.out.context.obj(Object.fromEntries([...this.resources].map(([key, value]) => [key.slice(1), value]))));
    if (this.needAppearances) acroForm.set(PDFName.of('NeedAppearances'), PDFBool.True);
    this.out.catalog.set(PDFName.of('AcroForm'), this.out.context.register(acroForm));
  }
}

async function split(job: FileJob): Promise<EditResult> {
  const doc = await load(job.inputs[0]);
  const base = stem(job.inputs[0].name);
  const count = doc.getPageCount();
  const mode = text(job, 'splitMode', 'range');
  const groups: { name: string; pages: number[] }[] = [];
  if (mode === 'every') doc.getPageIndices().forEach(n => groups.push({ name: `${base}-page-${n + 1}.pdf`, pages: [n] }));
  else if (mode === 'chunks') {
    const size = Math.floor(number(job, 'chunkSize', 1));
    if (size < 1) fail('INVALID_OPTIONS', 'Pages per file must be 1 or more.');
    for (let first = 0; first < count; first += size) {
      const pages = doc.getPageIndices().slice(first, first + size);
      groups.push({ name: `${base}-pages-${first + 1}-${pages[pages.length - 1] + 1}.pdf`, pages });
    }
  } else groups.push({ name: `${base}-selected-pages.pdf`, pages: pageRanges(text(job, 'pages'), count) });
  const files: OutputFile[] = [];
  for (const group of groups) {
    const out = await PDFDocument.create();
    for (const page of await out.copyPages(doc, group.pages)) out.addPage(page);
    files.push(pdfFile(group.name, await out.save()));
  }
  return { files };
}

async function rotate(job: FileJob): Promise<EditResult> {
  const doc = await load(job.inputs[0]);
  const angle = number(job, 'angle', 90);
  if (![90, 180, 270].includes(angle)) fail('INVALID_OPTIONS', 'Choose a rotation of 90, 180 or 270 degrees.');
  for (const n of pageRanges(text(job, 'pages'), doc.getPageCount())) {
    const page = doc.getPage(n);
    page.setRotation(degrees((page.getRotation().angle + angle) % 360));
  }
  return { files: [pdfFile(`${stem(job.inputs[0].name)}-rotated.pdf`, await doc.save())] };
}

const sizeLabel = (kb: number) => kb >= 1024 && kb % 1024 === 0 ? `${kb / 1024} MB` : `${kb} KB`;
function fitDescription(fitted: FitResult, target: string): string {
  switch (fitted.method) {
    case 'unchanged': return `Already under ${target}, returned unchanged`;
    case 'lossless': return 'Lossless compression, text and images kept';
    case 'images': return 'Images recompressed, text kept';
    case 'rasterized': return fitted.textRemoved
      ? 'Pages converted to images. The text layer was removed, so text is no longer selectable or searchable.'
      : 'Pages converted to images. The PDF had no selectable text, so none was lost.';
  }
}

async function compressToSize(job: FileJob, progress: Progress): Promise<EditResult> {
  const targetKb = number(job, 'targetKb', 0);
  if (!(targetKb > 0)) fail('INVALID_OPTIONS', 'Enter the target size in KB.');
  const original = new Uint8Array(await job.inputs[0].arrayBuffer());
  const target = sizeLabel(targetKb);
  const name = `${stem(job.inputs[0].name)}-under-${targetKb}kb.pdf`;
  if (isEncryptedPdf(original)) {
    // An encrypted PDF cannot be rewritten without its password, but one that already fits is still useful as it is.
    if (original.length > Math.round(targetKb * 1024)) fail('PASSWORD_REQUIRED', ENCRYPTED_MESSAGE);
    return { files: [pdfFile(name, original)], engineUsed: `Already under ${target}, returned unchanged. It is still password protected or restricted, which some upload portals refuse. Unlock PDF removes that.` };
  }
  const fitted = await fitPdfToSize(original, Math.round(targetKb * 1024), { allowRasterize: job.options.allowRasterize !== false, progress, loadRenderer: () => openRenderer(original) });
  return { files: [pdfFile(name, fitted.bytes)], engineUsed: fitDescription(fitted, target) };
}

/** Pages chosen by a first / last / all / custom select plus a page number. */
function choosePages(job: FileJob, count: number): number[] {
  const which = text(job, 'signPage', 'last');
  if (which === 'all') return Array.from({ length: count }, (_, i) => i);
  if (which === 'first') return [0];
  if (which === 'custom') {
    const page = Math.floor(number(job, 'page', 1));
    if (page < 1 || page > count) fail('INVALID_OPTIONS', `Choose a page between 1 and ${count}.`);
    return [page - 1];
  }
  return [count - 1];
}

async function sign(job: FileJob): Promise<EditResult> {
  const signature = text(job, 'signatureImage');
  if (!signature) fail('INVALID_OPTIONS', 'Draw or upload your signature first.');
  const doc = await load(job.inputs[0]);
  const image = await embedImageBytes(doc, dataUrlBytes(signature));
  const percent = number(job, 'signWidth', 30);
  if (percent < 5 || percent > 100) fail('INVALID_OPTIONS', 'Set the signature width between 5 and 100 percent of the page.');
  const [vertical, horizontal] = text(job, 'signPosition', 'bottom-right').split('-');
  for (const n of choosePages(job, doc.getPageCount())) {
    const page = doc.getPage(n);
    const f = frameOf(page);
    const width = f.width * percent / 100;
    const height = width * image.height / image.width;
    const u = horizontal === 'left' ? SIGN_MARGIN : horizontal === 'center' ? (f.width - width) / 2 : f.width - SIGN_MARGIN - width;
    const v = vertical === 'top' ? SIGN_MARGIN : f.height - SIGN_MARGIN - height;
    page.drawImage(image, { ...anchor(f, Math.max(0, u), Math.max(0, v), height), width, height });
  }
  return { files: [pdfFile(`${stem(job.inputs[0].name)}-signed.pdf`, await doc.save())] };
}

async function annotate(job: FileJob): Promise<EditResult> {
  const doc = await load(job.inputs[0]);
  const type = text(job, 'type', 'text');
  const u = number(job, 'x', 50);
  const v = number(job, 'y', 50);
  const indices = pageRanges(text(job, 'pages'), doc.getPageCount());
  if (type === 'image') {
    const source = text(job, 'image');
    if (!source) fail('INVALID_OPTIONS', 'Choose an image to add.');
    const image = await embedImageBytes(doc, dataUrlBytes(source));
    const width = number(job, 'imageWidth', 150);
    if (!(width > 0)) fail('INVALID_OPTIONS', 'Set the image width to more than 0 pt.');
    const height = width * image.height / image.width;
    for (const n of indices) {
      const page = doc.getPage(n);
      const f = frameOf(page);
      checkInside(f, u, v, n + 1);
      page.drawImage(image, { ...anchor(f, u, v, height), width, height });
    }
  } else {
    const value = text(job, 'text').trim();
    if (!value) fail('INVALID_OPTIONS', 'Type the text to add.');
    const size = number(job, 'size', 14);
    if (!(size > 0)) fail('INVALID_OPTIONS', 'Set the font size to more than 0.');
    const font = await doc.embedFont(StandardFonts.Helvetica);
    checkText(font, value);
    for (const n of indices) {
      const page = doc.getPage(n);
      const f = frameOf(page);
      checkInside(f, u, v, n + 1);
      drawLine(page, f, value, font, size, u, v + font.heightAtSize(size, { descender: false }));
    }
  }
  return { files: [pdfFile(`${stem(job.inputs[0].name)}-edited.pdf`, await doc.save())] };
}

async function headersAndFooters(job: FileJob): Promise<EditResult> {
  const header = text(job, 'headerText').trim();
  const footer = text(job, 'footerText').trim();
  if (!header && !footer) fail('INVALID_OPTIONS', 'Type a header, a footer or both.');
  const size = number(job, 'fontSize', 10);
  if (size < 4 || size > 72) fail('INVALID_OPTIONS', 'Set the font size between 4 and 72.');
  const align = text(job, 'align', 'center');
  const doc = await load(job.inputs[0]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  checkText(font, header + footer);
  const pages = doc.getPages();
  const fill = (template: string, n: number) => template.replaceAll('{n}', String(n)).replaceAll('{total}', String(pages.length));
  pages.forEach((page, i) => {
    const f = frameOf(page);
    for (const [template, baseline] of [[header, HEADER_MARGIN + font.heightAtSize(size, { descender: false })], [footer, f.height - HEADER_MARGIN]] as const) {
      if (!template) continue;
      const value = fill(template, i + 1);
      const width = font.widthOfTextAtSize(value, size);
      if (width > f.width - 2 * HEADER_MARGIN) fail('INVALID_OPTIONS', `"${value}" is too wide for page ${i + 1}. Use shorter text or a smaller font.`);
      const u = align === 'left' ? HEADER_MARGIN : align === 'right' ? f.width - HEADER_MARGIN - width : (f.width - width) / 2;
      drawLine(page, f, value, font, size, u, baseline);
    }
  });
  return { files: [pdfFile(`${stem(job.inputs[0].name)}-headers-footers.pdf`, await doc.save())] };
}

async function crop(job: FileJob): Promise<EditResult> {
  const [top, bottom, left, right] = ['marginTop', 'marginBottom', 'marginLeft', 'marginRight'].map(key => number(job, key, 0) * MM);
  if ([top, bottom, left, right].some(m => m < 0)) fail('INVALID_OPTIONS', 'Margins cannot be negative.');
  if (!(top || bottom || left || right)) fail('INVALID_OPTIONS', 'Enter how much to trim from at least one edge.');
  const doc = await load(job.inputs[0]);
  doc.getPages().forEach((page, i) => {
    const f = frameOf(page);
    if (left + right >= f.width || top + bottom >= f.height) fail('INVALID_OPTIONS', `The margins are larger than page ${i + 1}, which is ${Math.round(f.width / MM)} by ${Math.round(f.height / MM)} mm.`);
    const a = toPdf(f, left, top);
    const b = toPdf(f, f.width - right, f.height - bottom);
    page.setCropBox(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  });
  return { files: [pdfFile(`${stem(job.inputs[0].name)}-cropped.pdf`, await doc.save())] };
}

async function addBlankPages(job: FileJob, progress: Progress): Promise<EditResult> {
  const count = Math.floor(number(job, 'count', 1));
  if (count < 1 || count > 100) fail('INVALID_OPTIONS', 'Add between 1 and 100 blank pages.');
  const position = text(job, 'position', 'end');
  const size = text(job, 'blankSize', 'match');
  const files: OutputFile[] = [];
  for (let i = 0; i < job.inputs.length; i++) {
    progress(i / job.inputs.length, `Adding pages to document ${i + 1} of ${job.inputs.length}`);
    const doc = await load(job.inputs[i]);
    const total = doc.getPageCount();
    let index = total;
    if (position === 'start') index = 0;
    else if (position === 'after') {
      index = Math.floor(number(job, 'afterPage', 1));
      if (index < 1 || index > total) fail('INVALID_OPTIONS', `${job.inputs[i].name} has ${total} pages. Choose a page between 1 and ${total}.`);
    }
    const neighbour = total ? doc.getPage(Math.max(0, index - 1)) : undefined;
    const dimensions: [number, number] = size === 'a4' ? [595.28, 841.89] : size === 'letter' ? [612, 792] : neighbour ? [neighbour.getWidth(), neighbour.getHeight()] : [595.28, 841.89];
    for (let k = 0; k < count; k++) {
      const page = doc.insertPage(index + k, dimensions);
      if (size === 'match' && neighbour) page.setRotation(neighbour.getRotation());
    }
    files.push(pdfFile(`${stem(job.inputs[i].name)}-blank-pages.pdf`, await doc.save()));
  }
  return { files };
}

async function flatten(job: FileJob, suffix: string): Promise<EditResult> {
  const doc = await load(job.inputs[0]);
  const result = flattenDocument(doc);
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const kept = result.kept ? `${plural(result.kept, 'annotation has', 'annotations have')} no drawn appearance, such as a text box, and ${result.kept === 1 ? 'was' : 'were'} left as ${result.kept === 1 ? 'it is' : 'they are'}.` : '';
  if (!result.flattened) fail('NOTHING_FOUND', kept ? `Nothing could be flattened: ${kept}` : 'This PDF has no form fields or annotations to flatten.');
  const notes = result.notes ? (result.notes === 1
    ? '1 sticky note is now an icon on the page. Its comment text is not part of the page.'
    : `${result.notes} sticky notes are now icons on the page. Their comment text is not part of the page.`) : '';
  return { files: [pdfFile(`${stem(job.inputs[0].name)}${suffix}.pdf`, await doc.save())], engineUsed: [notes, kept].filter(Boolean).join(' ') || undefined };
}

const numbers = (value: PDFObject | undefined) => value instanceof PDFArray ? value.asArray().map(item => item instanceof PDFNumber ? item.asNumber() : NaN) : [];

/** The stream an annotation shows on screen: its normal appearance, picked by state for check boxes and radio buttons. */
function appearanceRef(doc: PDFDocument, annot: PDFDict): PDFRef | undefined {
  const appearances = annot.lookup(PDFName.of('AP'));
  if (!(appearances instanceof PDFDict)) return undefined;
  let raw = appearances.get(PDFName.of('N'));
  let normal = appearances.lookup(PDFName.of('N'));
  if (normal instanceof PDFDict) {
    const state = annot.lookup(PDFName.of('AS'));
    if (!(state instanceof PDFName)) return undefined;
    raw = normal.get(state);
    normal = normal.lookup(state);
  }
  if (!(normal instanceof PDFStream)) return undefined;
  normal.dict.set(PDFName.of('Type'), PDFName.of('XObject'));
  normal.dict.set(PDFName.of('Subtype'), PDFName.of('Form'));
  return raw instanceof PDFRef ? raw : doc.context.register(normal);
}

/** A colour from an annotation's /C or /IC array: gray, RGB or CMYK. */
function annotColor(value: PDFObject | undefined) {
  const c = numbers(value);
  if (c.length === 1) return grayscale(c[0]);
  if (c.length === 3) return rgb(c[0], c[1], c[2]);
  if (c.length === 4) return cmyk(c[0], c[1], c[2], c[3]);
  return undefined;
}

/**
 * Draws the annotations that viewers draw themselves because the file stores no appearance for them:
 * sticky notes as a note icon, text markup, boxes, ellipses, lines and ink. Returns false for any other kind.
 */
function drawWithoutAppearance(page: PDFPage, annot: PDFDict, subtype: PDFObject | undefined): boolean {
  const [x1, y1, x2, y2] = numbers(annot.lookup(PDFName.of('Rect')));
  if (![x1, y1, x2, y2].every(Number.isFinite)) return false;
  const rect = { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
  const color = annotColor(annot.lookup(PDFName.of('C')));
  const opacityValue = annot.lookup(PDFName.of('CA'));
  const opacity = opacityValue instanceof PDFNumber ? opacityValue.asNumber() : 1;
  const style = annot.lookup(PDFName.of('BS'));
  const styleWidth = style instanceof PDFDict ? style.lookup(PDFName.of('W')) : undefined;
  const border = styleWidth instanceof PDFNumber ? styleWidth.asNumber() : numbers(annot.lookup(PDFName.of('Border')))[2] ?? 1;
  // Text markup covers one box per line of text, given as four corners in /QuadPoints.
  const quads = () => {
    const q = numbers(annot.lookup(PDFName.of('QuadPoints')));
    const boxes = [];
    for (let i = 0; i + 7 < q.length; i += 8) {
      const xs = [q[i], q[i + 2], q[i + 4], q[i + 6]], ys = [q[i + 1], q[i + 3], q[i + 5], q[i + 7]];
      boxes.push({ x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) });
    }
    return boxes.length ? boxes : [rect];
  };
  switch (subtype) {
    case PDFName.of('Text'): {
      const ink = grayscale(0.25);
      page.drawRectangle({ ...rect, color: color ?? rgb(1, 0.85, 0.2), borderColor: ink, borderWidth: 0.6, opacity });
      for (const level of [0.3, 0.5, 0.7]) {
        page.drawLine({ start: { x: rect.x + rect.width * 0.2, y: rect.y + rect.height * level }, end: { x: rect.x + rect.width * 0.8, y: rect.y + rect.height * level }, thickness: Math.max(0.6, rect.height * 0.06), color: ink, opacity });
      }
      return true;
    }
    case PDFName.of('Highlight'):
      for (const box of quads()) page.drawRectangle({ ...box, color: color ?? rgb(1, 1, 0), opacity, blendMode: BlendMode.Multiply });
      return true;
    case PDFName.of('Underline'):
    case PDFName.of('Squiggly'):
    case PDFName.of('StrikeOut'):
      for (const box of quads()) {
        const y = box.y + box.height * (subtype === PDFName.of('StrikeOut') ? 0.45 : 0.08);
        page.drawLine({ start: { x: box.x, y }, end: { x: box.x + box.width, y }, thickness: Math.max(0.5, box.height / 14), color: color ?? rgb(0, 0, 0), opacity });
      }
      return true;
    case PDFName.of('Square'):
    case PDFName.of('Circle'): {
      const fill = annotColor(annot.lookup(PDFName.of('IC')));
      const inner = { x: rect.x + border / 2, y: rect.y + border / 2, width: rect.width - border, height: rect.height - border };
      const outline = { color: fill, borderColor: border > 0 ? color : undefined, borderWidth: border, opacity, borderOpacity: opacity };
      if (subtype === PDFName.of('Square')) page.drawRectangle({ ...inner, ...outline });
      else page.drawEllipse({ x: inner.x + inner.width / 2, y: inner.y + inner.height / 2, xScale: inner.width / 2, yScale: inner.height / 2, ...outline });
      return true;
    }
    case PDFName.of('Line'): {
      const [lx1, ly1, lx2, ly2] = numbers(annot.lookup(PDFName.of('L')));
      if (![lx1, ly1, lx2, ly2].every(Number.isFinite)) return false;
      page.drawLine({ start: { x: lx1, y: ly1 }, end: { x: lx2, y: ly2 }, thickness: border || 1, color: color ?? rgb(0, 0, 0), opacity });
      return true;
    }
    case PDFName.of('Ink'): {
      const strokes = annot.lookup(PDFName.of('InkList'));
      if (!(strokes instanceof PDFArray)) return false;
      for (const stroke of strokes.asArray().map(item => numbers(page.doc.context.lookup(item)))) {
        for (let i = 0; i + 3 < stroke.length; i += 2) {
          page.drawLine({ start: { x: stroke[i], y: stroke[i + 1] }, end: { x: stroke[i + 2], y: stroke[i + 3] }, thickness: border || 1, color: color ?? rgb(0, 0, 0), opacity, lineCap: LineCapStyle.Round });
        }
      }
      return true;
    }
    default:
      return false;
  }
}

export interface FlattenResult {
  /** Form fields and annotations burned into the pages or removed because they were hidden. */
  flattened: number;
  /** Sticky notes drawn as an icon; their comment text is not on the page. */
  notes: number;
  /** Annotations left in place because there is nothing to draw for them, such as a text box without an appearance. */
  kept: number;
}

/**
 * Burns form fields and annotations into the page content, the way a viewer shows them, then removes them.
 * Links stay clickable. Annotations without a stored appearance are drawn the way viewers draw them when that is
 * well defined, and kept otherwise.
 */
export function flattenDocument(doc: PDFDocument): FlattenResult {
  const acroForm = doc.catalog.getAcroForm();
  if (acroForm && acroForm.getAllFields().length) {
    // Draws appearances for fields that have none or whose value changed since they were drawn.
    try { doc.getForm().updateFieldAppearances(); } catch { fail('LIMIT_EXCEEDED', 'A form field contains characters the built-in font cannot draw, so the form cannot be flattened.'); }
  }
  const result: FlattenResult = { flattened: 0, notes: 0, kept: 0 };
  for (const page of doc.getPages()) {
    const annots = page.node.Annots();
    if (!annots) continue;
    const kept: PDFObject[] = [];
    for (let i = 0; i < annots.size(); i++) {
      const raw = annots.get(i);
      const annot = annots.lookup(i);
      if (!(annot instanceof PDFDict)) continue;
      const subtype = annot.lookup(PDFName.of('Subtype'));
      if (subtype === PDFName.of('Link')) { kept.push(raw); continue; }
      if (subtype === PDFName.of('Popup')) continue;
      const flags = annot.lookup(PDFName.of('F'));
      const hidden = flags instanceof PDFNumber && (flags.asNumber() & (2 | 32)) !== 0;
      const ref = hidden ? undefined : appearanceRef(doc, annot);
      if (!ref) {
        if (subtype === PDFName.of('Widget') || hidden) result.flattened++;
        else if (drawWithoutAppearance(page, annot, subtype)) {
          result.flattened++;
          if (subtype === PDFName.of('Text')) result.notes++;
        } else { result.kept++; kept.push(raw); }
        continue;
      }
      const stream = doc.context.lookup(ref, PDFStream);
      const [x1, y1, x2, y2] = numbers(annot.lookup(PDFName.of('Rect')));
      const [bx1, by1, bx2, by2] = numbers(stream.dict.lookup(PDFName.of('BBox')));
      const matrix = numbers(stream.dict.lookup(PDFName.of('Matrix')));
      const [a, b, c, d, e, g] = matrix.length === 6 ? matrix : [1, 0, 0, 1, 0, 0];
      const corners = [[bx1, by1], [bx2, by1], [bx1, by2], [bx2, by2]].map(([x, y]) => [a * x + c * y + e, b * x + d * y + g]);
      const minX = Math.min(...corners.map(p => p[0])), maxX = Math.max(...corners.map(p => p[0]));
      const minY = Math.min(...corners.map(p => p[1])), maxY = Math.max(...corners.map(p => p[1]));
      const rect = { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
      result.flattened++;
      if (subtype === PDFName.of('Text')) result.notes++;
      if (![rect.x, rect.y, rect.w, rect.h, minX, minY, maxX, maxY].every(Number.isFinite) || maxX <= minX || maxY <= minY || !rect.w || !rect.h) continue;
      // Maps the transformed appearance box onto the annotation rectangle (PDF 2.0, section 12.5.5).
      const sx = rect.w / (maxX - minX), sy = rect.h / (maxY - minY);
      const name = page.node.newXObject('Flat', ref);
      page.pushOperators(pushGraphicsState(), concatTransformationMatrix(sx, 0, 0, sy, rect.x - minX * sx, rect.y - minY * sy), drawObject(name), popGraphicsState());
    }
    page.node.set(PDFName.of('Annots'), doc.context.obj(kept));
  }
  if (acroForm) doc.catalog.delete(PDFName.of('AcroForm'));
  return result;
}

async function exportCopy(job: FileJob, progress: Progress): Promise<EditResult> {
  const mode = text(job, 'exportMode', 'flatten');
  if (mode === 'flatten') return flatten(job, '-flattened');
  if (mode !== 'grayscale') fail('INVALID_OPTIONS', 'Choose Flatten or Grayscale.');
  const renderer = await openRenderer(new Uint8Array(await job.inputs[0].arrayBuffer()));
  try {
    if (renderer.numPages > MAX_RENDER_PAGES) fail('LIMIT_EXCEEDED', `This PDF has ${renderer.numPages} pages. Grayscale export works up to ${MAX_RENDER_PAGES} pages, so split it first.`);
    const out = await PDFDocument.create();
    for (let n = 1; n <= renderer.numPages; n++) {
      progress((n - 1) / renderer.numPages, `Converting page ${n} of ${renderer.numPages} to grayscale`);
      const page = await renderer.getPage(n);
      const points = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(150 / 72, Math.sqrt(MAX_RENDER_PIXELS / (points.width * points.height))) });
      const canvas = new OffscreenCanvas(Math.max(1, Math.ceil(viewport.width)), Math.max(1, Math.ceil(viewport.height)));
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: context, viewport }).promise;
      page.cleanup();
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      const data = pixels.data;
      for (let p = 0; p < data.length; p += 4) data[p] = data[p + 1] = data[p + 2] = Math.round(0.2126 * data[p] + 0.7152 * data[p + 1] + 0.0722 * data[p + 2]);
      context.putImageData(pixels, 0, 0);
      const jpeg = await out.embedJpg(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer());
      out.addPage([points.width, points.height]).drawImage(jpeg, { x: 0, y: 0, width: points.width, height: points.height });
    }
    return { files: [pdfFile(`${stem(job.inputs[0].name)}-grayscale.pdf`, await out.save())], engineUsed: 'Pages converted to grayscale images, text is no longer selectable' };
  } finally { await renderer.destroy(); }
}

/** Re-encodes any browser-readable image as JPEG on a solid background, applying its EXIF orientation. */
async function toJpeg(file: File, background: string): Promise<Uint8Array> {
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); } catch { fail('UNSUPPORTED_FORMAT', `${file.name} could not be read as an image.`); }
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 })).arrayBuffer());
}

/** JPEG and PNG are embedded as they are, keeping full quality. Rotated phone photos, WebP and AVIF are re-encoded. */
async function embedPhoto(out: PDFDocument, file: File, background: string, preferJpeg: boolean): Promise<PDFImage> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (isJpeg(bytes)) {
    const { default: exifr } = await import('exifr');
    const orientation = await exifr.orientation(bytes).catch(() => undefined);
    if (!orientation || orientation === 1) return out.embedJpg(bytes);
  } else if (isPng(bytes) && !preferJpeg) return out.embedPng(bytes);
  return out.embedJpg(await toJpeg(file, background));
}

async function imagesToPdf(job: FileJob, progress: Progress): Promise<EditResult> {
  const out = await PDFDocument.create();
  const targetKb = number(job, 'targetKb', 0);
  const pageSize = text(job, 'pageSize', 'original');
  const fit = text(job, 'fit', 'contain');
  const margin = Math.max(0, number(job, 'margin', 0));
  const background = text(job, 'bgColor', '#ffffff');
  const white = /^#?f{6}$/i.test(background.trim());
  for (let i = 0; i < job.inputs.length; i++) {
    progress(i / job.inputs.length, `Adding image ${i + 1} of ${job.inputs.length}`);
    const image = await embedPhoto(out, job.inputs[i], background, targetKb > 0);
    const landscape = image.width > image.height;
    const paper: [number, number] | null = pageSize === 'a4' ? [595.28, 841.89] : pageSize === 'letter' ? [612, 792] : null;
    const [pageWidth, pageHeight] = paper ? (landscape ? [paper[1], paper[0]] : paper) : [image.width + 2 * margin, image.height + 2 * margin];
    const area = { x: margin, y: margin, w: pageWidth - 2 * margin, h: pageHeight - 2 * margin };
    const scale = (fit === 'cover' ? Math.max : Math.min)(area.w / image.width, area.h / image.height);
    const width = image.width * scale, height = image.height * scale;
    const page = out.addPage([pageWidth, pageHeight]);
    if (!white) page.drawRectangle({ x: 0, y: 0, width: pageWidth, height: pageHeight, color: hexColor(background) });
    page.pushOperators(pushGraphicsState(), rectangle(area.x, area.y, area.w, area.h), clip(), endPath());
    page.drawImage(image, { x: area.x + (area.w - width) / 2, y: area.y + (area.h - height) / 2, width, height });
    page.pushOperators(popGraphicsState());
  }
  let bytes = await out.save();
  let engineUsed: string | undefined;
  if (targetKb > 0) {
    const pdf = bytes;
    const fitted = await fitPdfToSize(pdf, Math.round(targetKb * 1024), { allowRasterize: true, progress, loadRenderer: () => openRenderer(pdf) });
    bytes = fitted.bytes;
    engineUsed = fitDescription(fitted, sizeLabel(targetKb));
  }
  return { files: [pdfFile(`${stem(job.inputs[0].name)}-from-images.pdf`, bytes)], engineUsed };
}
