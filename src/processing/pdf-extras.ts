// Hidden data outside the document metadata: comments (with their authors and dates), attached files, and XMP blocks
// attached to pages, images or other objects. View PDF Metadata reports them and Remove clears them.
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFStream, PDFString, type PDFObject } from 'pdf-lib';

/** Markup annotations: the ones a person adds while reviewing. Links and form fields are part of the document and are left alone. */
const COMMENT_TYPES = new Set(['Text', 'FreeText', 'Line', 'Square', 'Circle', 'Polygon', 'PolyLine', 'Highlight', 'Underline', 'Squiggly', 'StrikeOut', 'Stamp', 'Caret', 'Ink', 'Sound', 'Redact']);
/** Who and when on a comment. */
const IDENTITY_KEYS = ['T', 'M', 'CreationDate'];

export interface PdfComment { page: number; type: string; author: string; date: string; text: string }
export interface PdfAttachment { name: string; size?: number }
export interface PdfExtras { comments: PdfComment[]; attachments: PdfAttachment[]; xmp: string[] }

const name = (value: string) => PDFName.of(value);
const text = (value: PDFObject | undefined) => value instanceof PDFString || value instanceof PDFHexString ? value.decodeText().trim() : '';

/** PDF dates look like D:20241102093000Z or D:20241102093000+05'30'. Returns "2024-11-02 09:30:00 UTC" when the zone is known. */
export function pdfDate(value: string): string {
  const m = /^D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?(?:(Z)|([+-])(\d{2})'?(\d{2})?'?)?/.exec(value);
  if (!m) return value;
  const [, y, mo = '01', d = '01', h = '00', mi = '00', s = '00', z, sign, oh = '00', om = '00'] = m;
  if (!z && !sign) return `${y}-${mo}-${d} ${h}:${mi}:${s}`;
  const offset = sign ? (sign === '-' ? -1 : 1) * (Number(oh) * 60 + Number(om)) : 0;
  const date = new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi - offset, +s));
  return Number.isNaN(date.getTime()) ? value : date.toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC');
}

function annotations(doc: PDFDocument) {
  return doc.getPages().flatMap((page, index) => {
    const annots = page.node.lookupMaybe(name('Annots'), PDFArray);
    return (annots?.asArray() ?? []).map(entry => ({ page: index + 1, entry, dict: doc.context.lookupMaybe(entry, PDFDict), annots }));
  });
}
const subtype = (dict: PDFDict | undefined) => dict?.lookupMaybe(name('Subtype'), PDFName)?.decodeText() ?? '';

function fileSpecName(spec: PDFDict | undefined) { return text(spec?.lookup(name('UF'))) || text(spec?.lookup(name('F'))) || 'unnamed file'; }
function fileSpecSize(spec: PDFDict | undefined) {
  const stream = spec?.lookupMaybe(name('EF'), PDFDict)?.lookup(name('F'));
  if (!(stream instanceof PDFStream)) return undefined;
  const size = stream.dict.lookupMaybe(name('Params'), PDFDict)?.lookupMaybe(name('Size'), PDFNumber)?.asNumber();
  return size ?? (stream instanceof PDFRawStream ? stream.contents.length : undefined);
}

/** Walks the EmbeddedFiles name tree, which holds [name, file spec] pairs and may be split into Kids. */
function embeddedFiles(doc: PDFDocument): { key: string; value: PDFObject }[] {
  const root = doc.catalog.lookupMaybe(name('Names'), PDFDict)?.lookupMaybe(name('EmbeddedFiles'), PDFDict);
  const found: { key: string; value: PDFObject }[] = [];
  const seen = new Set<PDFDict>();
  const walk = (node: PDFDict | undefined) => {
    if (!node || seen.has(node)) return;
    seen.add(node);
    const names = node.lookupMaybe(name('Names'), PDFArray);
    for (let i = 0; names && i + 1 < names.size(); i += 2) found.push({ key: text(names.lookup(i)), value: names.get(i + 1) });
    for (const kid of node.lookupMaybe(name('Kids'), PDFArray)?.asArray() ?? []) walk(doc.context.lookupMaybe(kid, PDFDict));
  };
  walk(root);
  return found;
}

/** Every dictionary other than the document catalog that carries its own XMP block, described by where it sits. */
function xmpOwners(doc: PDFDocument): { dict: PDFDict; place: string }[] {
  const pages = new Map(doc.getPages().map((page, index) => [page.node as PDFDict, `page ${index + 1}`]));
  const owners: { dict: PDFDict; place: string }[] = [];
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    const dict = object instanceof PDFDict ? object : object instanceof PDFStream ? object.dict : undefined;
    if (!dict || dict === doc.catalog || !dict.has(name('Metadata'))) continue;
    const kind = dict.lookupMaybe(name('Subtype'), PDFName)?.decodeText();
    owners.push({ dict, place: pages.get(dict) ?? (kind === 'Image' ? 'an image' : kind === 'Form' ? 'a drawing' : 'another object') });
  }
  return owners;
}

export function findExtras(doc: PDFDocument): PdfExtras {
  const comments: PdfComment[] = [];
  const attachments: PdfAttachment[] = embeddedFiles(doc).map(({ key, value }) => {
    const spec = doc.context.lookupMaybe(value, PDFDict);
    return { name: key || fileSpecName(spec), size: fileSpecSize(spec) };
  });
  for (const { page, dict } of annotations(doc)) {
    const type = subtype(dict);
    if (type === 'FileAttachment') {
      const spec = dict!.lookupMaybe(name('FS'), PDFDict);
      attachments.push({ name: `${fileSpecName(spec)} (on page ${page})`, size: fileSpecSize(spec) });
    } else if (COMMENT_TYPES.has(type)) {
      const date = text(dict!.lookup(name('M'))) || text(dict!.lookup(name('CreationDate')));
      comments.push({ page, type, author: text(dict!.lookup(name('T'))), date: date ? pdfDate(date) : '', text: text(dict!.lookup(name('Contents'))) });
    }
  }
  return { comments, attachments, xmp: xmpOwners(doc).map(owner => owner.place) };
}

/**
 * Clears what findExtras reports. Always: comment authors and dates, and every XMP block outside the catalog.
 * With deleteComments: also the comments themselves (with their pop-ups) and every attached file.
 * Removed objects are emptied, not only unlinked, because a tagged PDF's structure tree may still point at them.
 */
export function clearExtras(doc: PDFDocument, deleteComments: boolean) {
  for (const { dict } of xmpOwners(doc)) dict.delete(name('Metadata'));
  const emptied = new Set<string>();
  const empty = (ref: PDFObject | undefined) => { if (ref instanceof PDFRef && !emptied.has(ref.toString())) { emptied.add(ref.toString()); doc.context.assign(ref, doc.context.obj({})); } };
  for (const { entry, dict, annots } of annotations(doc)) {
    const type = subtype(dict);
    if (!dict || !(COMMENT_TYPES.has(type) || type === 'FileAttachment' || type === 'Popup')) continue;
    if (!deleteComments) { if (type !== 'Popup') for (const key of IDENTITY_KEYS) dict.delete(name(key)); continue; }
    if (type === 'FileAttachment') empty(dict.get(name('FS')));
    const index = annots?.indexOf(entry);
    if (index !== undefined) annots!.remove(index);
    empty(entry);
  }
  if (!deleteComments) return;
  for (const { value } of embeddedFiles(doc)) empty(value);
  doc.catalog.lookupMaybe(name('Names'), PDFDict)?.delete(name('EmbeddedFiles'));
  doc.catalog.delete(name('AF'));
}

export function describeExtras(extras: PdfExtras): { rows: [string, string][]; details: string } {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const size = (bytes?: number) => bytes === undefined ? '' : bytes < 1024 ? `, ${bytes} bytes` : `, ${Math.round(bytes / 102.4) / 10} KB`;
  const rows: [string, string][] = [
    ['Comments', extras.comments.length ? `${plural(extras.comments.length, 'comment')} (listed below)` : 'None'],
    ['Attached files', extras.attachments.length ? extras.attachments.map(file => `${file.name}${size(file.size)}`).join('; ') : 'None'],
    ['Other XMP blocks', extras.xmp.length ? `On ${extras.xmp.join(', ')}` : 'None'],
  ];
  const details = extras.comments.length
    ? '\n\nComments\n\n' + extras.comments.map(c => `Page ${c.page}, ${c.type}${c.author ? `, by ${c.author}` : ''}${c.date ? `, ${c.date}` : ''}${c.text ? `: ${c.text}` : ''}`).join('\n') + '\n'
    : '';
  return { rows, details };
}
