import { PDFDict, PDFDocument, PDFName, PDFRawStream, PDFStream, decodePDFRawStream } from 'pdf-lib';
import type { Qpdf, QpdfResult } from './qpdf';
import { shrinkPhotos } from './pdf-photos';
import { clearExtras, describeExtras, findExtras, type PdfExtras } from './pdf-extras';

/** One output of a qpdf tool, plus a short note on what was done that the result screen shows. */
export interface QpdfToolOutput { name: string; bytes: Uint8Array; mimeType: string; note?: string }
type Options = Record<string, string | number | boolean>;

const IN = 'input.pdf';
const OUT = 'output.pdf';

/** Errors carry a code prefix that normalizeError keeps, so the user sees this exact sentence. */
export function fail(code: string, message: string): never { throw new Error(`${code}: ${message}`); }

/** qpdf --requires-password: 0 needs a (different) password, 2 not encrypted, 3 encrypted but opens with the given password. */
type Lock = 'none' | 'opens' | 'locked';
function lockState(qpdf: Qpdf, input: Uint8Array, password = ''): Lock {
  const args = password ? ['--password=' + password, '--requires-password', IN] : ['--requires-password', IN];
  const { code } = qpdf.run(args, { [IN]: input });
  return code === 2 ? 'none' : code === 3 ? 'opens' : code === 0 ? 'locked' : fail('CORRUPTED_FILE', 'This file could not be read as a PDF.');
}

/** Runs qpdf on input.pdf (appended with output.pdf unless `files` says otherwise), turning its errors into sentences a person can act on. */
function write(qpdf: Qpdf, input: Uint8Array, args: string[], files = [IN, OUT], extra: Record<string, Uint8Array> = {}): { bytes: Uint8Array; result: QpdfResult } {
  const result = qpdf.run([...args, ...files], { ...extra, [IN]: input }, [OUT]);
  const bytes = result.files[OUT];
  if ((result.code === 0 || result.code === 3) && bytes?.length) return { bytes, result };
  if (/invalid password/.test(result.stderr)) fail('PASSWORD_REQUIRED', 'This PDF is password protected. Unlock it first with Unlock PDF.');
  if (/unable to find trailer|can't find PDF header|not a PDF/i.test(result.stderr)) fail('CORRUPTED_FILE', 'This file is too damaged to read: no PDF structure could be found in it.');
  fail('PROCESSING_FAILED', 'qpdf could not process this PDF. ' + (lastLine(result.stderr) || 'No details were reported.'));
}
function lastLine(text: string) { return text.trim().split('\n').pop()?.replace(/^qpdf: (input\.pdf: )?/, '') ?? ''; }
const damaged = (result: QpdfResult) => /file is damaged|attempting to reconstruct/i.test(result.stderr);
const pdf = (name: string, bytes: Uint8Array, note?: string): QpdfToolOutput => ({ name, bytes, mimeType: 'application/pdf', note });

export function protect(qpdf: Qpdf, input: Uint8Array, base: string, options: Options): QpdfToolOutput {
  const password = String(options.password ?? '');
  if (!password) fail('INVALID_OPTIONS', 'Enter a password to protect the PDF with.');
  if (String(options.confirmPassword ?? '') !== password) fail('INVALID_OPTIONS', 'The two passwords do not match. Type the same password in both fields.');
  if (lockState(qpdf, input) === 'locked') fail('PASSWORD_REQUIRED', 'This PDF already has a password. Unlock it first, then protect it with a new one.');
  // AES-256. The open password also serves as the owner password, so whoever can open the file keeps every permission.
  return pdf(`${base}-protected.pdf`, write(qpdf, input, ['--encrypt', password, password, '256', '--']).bytes, 'AES-256 encryption');
}

export function unlock(qpdf: Qpdf, input: Uint8Array, base: string, options: Options): QpdfToolOutput {
  const password = String(options.password ?? '');
  const state = lockState(qpdf, input, password);
  if (state === 'none') fail('NOTHING_FOUND', 'This PDF is not password protected, so there is nothing to unlock.');
  if (state === 'locked' && password) fail('INCORRECT_PASSWORD', 'That password did not open this PDF. Check for typing mistakes, capital letters and spaces, then try again.');
  if (state === 'locked') fail('PASSWORD_REQUIRED', 'This PDF needs its password to open. Enter the password and try again.');
  const args = password ? ['--password=' + password, '--decrypt'] : ['--decrypt'];
  return pdf(`${base}-unlocked.pdf`, write(qpdf, input, args).bytes, password ? 'Password removed' : 'Restrictions removed');
}

/** e-Aadhaar PDFs use the first four letters of the name in capitals plus the birth year (YYYY). */
export function aadhaarPasswords(name: string, year: string): string[] {
  const yyyy = year.trim();
  const current = new Date().getFullYear();
  if (!/^\d{4}$/.test(yyyy) || Number(yyyy) < 1900 || Number(yyyy) > current) fail('INVALID_OPTIONS', `Enter the year of birth as 4 digits between 1900 and ${current}, for example 1994.`);
  const upper = name.trim().toUpperCase();
  const letters = upper.replace(/[^A-Z]/g, '');
  if (!letters) fail('INVALID_OPTIONS', 'Enter your name in English letters, as it is printed on your Aadhaar.');
  // Exactly the first four letters, then the same with spaces dropped but punctuation kept ("K. RAMESH" gives K.RA), then the first four characters as typed, then the last name.
  const candidates = [letters.slice(0, 4), upper.replace(/\s+/g, '').slice(0, 4), upper.replace(/\s+/g, ' ').slice(0, 4), upper.split(/\s+/).pop()!.replace(/[^A-Z]/g, '').slice(0, 4)];
  return [...new Set(candidates.filter(Boolean).map(prefix => prefix + yyyy))];
}

export function unlockAadhaar(qpdf: Qpdf, input: Uint8Array, base: string, options: Options): QpdfToolOutput {
  const candidates = aadhaarPasswords(String(options.aadhaarName ?? ''), String(options.birthYear ?? ''));
  if (lockState(qpdf, input) === 'none') fail('NOTHING_FOUND', 'This PDF is not password protected, so there is nothing to unlock. It already opens anywhere.');
  const password = candidates.find(candidate => lockState(qpdf, input, candidate) === 'opens');
  if (!password) fail('INCORRECT_PASSWORD', 'This name and year of birth did not open the PDF. Check that the name matches your Aadhaar exactly, including spelling, and that the year is right.');
  return pdf(`${base}-unlocked.pdf`, write(qpdf, input, ['--password=' + password, '--decrypt']).bytes, 'Password removed');
}

/** Lossless levels rewrite the structure; strong also lets qpdf store suitable images as JPEG. */
export const COMPRESSION_ARGS: Record<string, string[]> = {
  light: ['--object-streams=generate', '--compress-streams=y'],
  balanced: ['--object-streams=generate', '--compress-streams=y', '--recompress-flate', '--compression-level=9', '--remove-unreferenced-resources=yes'],
  strong: ['--object-streams=generate', '--compress-streams=y', '--recompress-flate', '--compression-level=9', '--remove-unreferenced-resources=yes', '--optimize-images'],
};

export async function compress(qpdf: Qpdf, input: Uint8Array, base: string, options: Options): Promise<QpdfToolOutput> {
  const level = String(options.level || 'balanced');
  const args = COMPRESSION_ARGS[level] ?? COMPRESSION_ARGS.balanced;
  const state = lockState(qpdf, input);
  if (state === 'locked') fail('PASSWORD_REQUIRED', 'This PDF is password protected. Unlock it first with Unlock PDF.');
  let { bytes } = write(qpdf, input, args);
  let note: string | undefined;
  // qpdf leaves JPEG photos as they are. Strong also scales and re-encodes them (not for encrypted files, which pdf-lib cannot rewrite).
  if (level === 'strong' && state === 'none') {
    const photos = await shrinkPhotos(bytes).catch(() => ({ bytes, count: 0 }));
    if (photos.count) {
      bytes = write(qpdf, photos.bytes, COMPRESSION_ARGS.light).bytes;
      note = `${photos.count} ${photos.count === 1 ? 'photo' : 'photos'} recompressed`;
    }
  }
  // Never hand back a bigger file: an already compact PDF comes back unchanged.
  if (bytes.length >= input.length) return pdf(`${base}-compressed.pdf`, input, 'Already compact, original kept');
  return pdf(`${base}-compressed.pdf`, bytes, note);
}

export async function repair(qpdf: Qpdf, input: Uint8Array, base: string): Promise<QpdfToolOutput> {
  if (lockState(qpdf, input) === 'locked') fail('PASSWORD_REQUIRED', 'This PDF is password protected. Unlock it first with Unlock PDF, then repair the unlocked copy.');
  const { bytes, result } = write(qpdf, input, []);
  const name = `${base}-repaired.pdf`;
  if (!damaged(result)) return pdf(name, bytes, 'No damage found, structure rewritten');
  if (clean(qpdf, bytes)) return pdf(name, bytes, 'Damage found and rebuilt');
  // When the original trailer is lost, qpdf writes one without /Size. pdf-lib always writes a complete trailer, so one more pass through it fixes that.
  try {
    const rebuilt = write(qpdf, await (await PDFDocument.load(bytes, { updateMetadata: false })).save({ useObjectStreams: false }), []).bytes;
    if (clean(qpdf, rebuilt)) return pdf(name, rebuilt, 'Damage found and rebuilt');
  } catch { /* keep qpdf's result */ }
  return pdf(name, bytes, 'Partly repaired, some damage remains');
}
const clean = (qpdf: Qpdf, bytes: Uint8Array) => qpdf.run(['--check', IN], { [IN]: bytes }).code === 0;

/** Page order as the organizer sends it: original page indexes (duplicates allowed) with a clockwise rotation each. */
export function organize(qpdf: Qpdf, input: Uint8Array, base: string, options: Options): QpdfToolOutput {
  let pages: { index: number; rotate: number }[];
  try { pages = JSON.parse(String(options.pages || '[]')); } catch { pages = []; }
  if (!Array.isArray(pages) || !pages.length) fail('INVALID_OPTIONS', 'Keep at least one page. Wait for the page previews, then arrange the pages.');
  if (lockState(qpdf, input) === 'locked') fail('PASSWORD_REQUIRED', 'This PDF is password protected. Unlock it first with Unlock PDF.');
  const count = Number(qpdf.run(['--show-npages', IN], { [IN]: input }).stdout.trim());
  if (pages.some(page => !Number.isInteger(page.index) || page.index < 0 || page.index >= count)) fail('INVALID_OPTIONS', 'The page arrangement does not match this PDF. Select the file again.');
  const rotations = new Map<number, number[]>();
  pages.forEach((page, position) => {
    const angle = ((Math.round(Number(page.rotate) / 90) * 90) % 360 + 360) % 360;
    if (angle) rotations.set(angle, [...(rotations.get(angle) ?? []), position + 1]);
  });
  const rotate = [...rotations].map(([angle, at]) => `--rotate=+${angle}:${at.join(',')}`);
  // qpdf copies a page chosen twice as two pages and shares their fonts and images.
  return pdf(`${base}-organized.pdf`, write(qpdf, input, ['--empty', '--pages', IN, pages.map(page => page.index + 1).join(','), '--', ...rotate], [OUT]).bytes, `${pages.length} ${pages.length === 1 ? 'page' : 'pages'}`);
}

export async function metadata(qpdf: Qpdf, input: Uint8Array, base: string, options: Options): Promise<QpdfToolOutput> {
  const state = lockState(qpdf, input);
  if (state === 'locked') fail('PASSWORD_REQUIRED', 'This PDF is password protected. Unlock it first with Unlock PDF.');
  // Read a decrypted copy, so a PDF with only editing restrictions still shows its real values.
  const plain = state === 'none' ? input : write(qpdf, input, ['--decrypt']).bytes;
  const doc = await PDFDocument.load(plain, { updateMetadata: false });
  const extras = findExtras(doc);
  if (options.action === 'remove') return removeMetadata(qpdf, input, base, state, doc, extras, options.removeComments === true);
  const infoRef = doc.context.trailerInfo.Info;
  const info = infoRef ? doc.context.lookupMaybe(infoRef, PDFDict) : undefined;
  const date = (value?: Date) => value && !Number.isNaN(value.getTime()) ? value.toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC') : '';
  const known = new Set(['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer', 'CreationDate', 'ModDate']);
  const custom = (info?.keys() ?? []).map(key => key.decodeText()).filter(key => !known.has(key)).map(key => [key, decodeValue(info!.lookup(PDFName.of(key)))] as [string, string]);
  const firstPage = doc.getPageCount() ? doc.getPage(0).getSize() : undefined;
  const version = new TextDecoder('latin1').decode(input.subarray(0, 1024)).match(/%PDF-(\d\.\d)/)?.[1] ?? 'unknown';
  const encryption = state === 'none' ? 'None' : 'Opens without a password, with editing or copying restrictions';
  const xmp = xmpText(doc);
  const rows: [string, string][] = [
    ['Title', doc.getTitle() ?? ''], ['Author', doc.getAuthor() ?? ''], ['Subject', doc.getSubject() ?? ''], ['Keywords', doc.getKeywords() ?? ''],
    ['Creator', doc.getCreator() ?? ''], ['Producer', doc.getProducer() ?? ''], ['Created', date(doc.getCreationDate())], ['Modified', date(doc.getModificationDate())],
    ...custom, ['Pages', String(doc.getPageCount())], ['First page size', firstPage ? `${round(firstPage.width)} x ${round(firstPage.height)} pt (${mm(firstPage.width)} x ${mm(firstPage.height)} mm)` : ''],
    ['PDF version', version], ['Encryption', encryption], ['XMP metadata', xmp ? `Present (${xmp.length} characters, shown below)` : 'None'],
  ];
  const { rows: extraRows, details } = describeExtras(extras);
  rows.push(...extraRows);
  const text = `PDF metadata for ${base}.pdf\n\n` + rows.map(([key, value]) => `${key}: ${value || '(not set)'}`).join('\n') + details + (xmp ? `\n\nXMP metadata\n\n${xmp.trim()}\n` : '\n');
  return { name: `${base}-metadata.txt`, bytes: new TextEncoder().encode(text), mimeType: 'text/plain;charset=utf-8' };
}
/**
 * qpdf drops the document information (except the modification date) and the document XMP. When there are comments,
 * attachments or other XMP blocks, pdf-lib clears those first; an encrypted original then gets its encryption copied back.
 */
async function removeMetadata(qpdf: Qpdf, input: Uint8Array, base: string, state: Lock, doc: PDFDocument, extras: PdfExtras, deleteComments: boolean): Promise<QpdfToolOutput> {
  const removed = ['document information', 'all XMP metadata'];
  const kept: string[] = [];
  const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  let source = input;
  if (extras.comments.length || extras.attachments.length || extras.xmp.length) {
    clearExtras(doc, deleteComments);
    source = await doc.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false });
    if (deleteComments) {
      if (extras.comments.length) removed.push(count(extras.comments.length, 'comment'));
      if (extras.attachments.length) removed.push(count(extras.attachments.length, 'attached file'));
    } else {
      if (extras.comments.length) { removed.push('comment authors and dates'); kept.push(count(extras.comments.length, 'comment')); }
      if (extras.attachments.length) kept.push(count(extras.attachments.length, 'attached file'));
    }
  }
  const encrypted = source !== input && state !== 'none';
  const { bytes } = write(qpdf, source, ['--remove-info', '--remove-metadata', ...(encrypted ? ['--copy-encryption=original.pdf', '--encryption-file-password='] : [])], [IN, OUT], encrypted ? { 'original.pdf': input } : {});
  return pdf(`${base}-no-metadata.pdf`, bytes, `Removed ${removed.join(', ')}` + (kept.length ? ` · Kept ${kept.join(' and ')}` : ''));
}
const round = (n: number) => Math.round(n * 100) / 100;
const mm = (pt: number) => Math.round(pt / 72 * 25.4);
function decodeValue(value: unknown): string {
  const v = value as { decodeText?: () => string; asString?: () => string; toString(): string } | undefined;
  return v?.decodeText?.() ?? v?.toString() ?? '';
}
function xmpText(doc: PDFDocument): string {
  const stream = doc.catalog.lookupMaybe(PDFName.of('Metadata'), PDFStream);
  if (!stream) return '';
  const bytes = stream instanceof PDFRawStream ? decodePDFRawStream(stream).decode() : stream.getContents();
  return new TextDecoder().decode(bytes);
}
