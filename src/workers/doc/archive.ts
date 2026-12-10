// Lists and unpacks ZIP, TAR, GZIP and TAR.GZ archives with limits that are checked before
// anything is expanded, so a hostile archive cannot exhaust memory or write outside its folder.
import { Gunzip, inflateSync } from 'fflate';

export const LIMITS = { maxEntries: 1000, maxBytes: 500 * 1024 * 1024, maxRatio: 100, ratioFloorBytes: 10 * 1024 * 1024 };

export type ArchiveKind = 'zip' | 'tar' | 'tar.gz' | 'gzip';
export interface ArchiveEntry {
  name: string; size: number; compressedSize: number | null; type: 'file' | 'folder' | 'link' | 'other';
  encrypted: boolean; unsafe: boolean; read: (() => Uint8Array) | null;
}
export interface Archive { kind: ArchiveKind; entries: ArchiveEntry[]; totalSize: number; problems: string[]; }

const mb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1048576))} MB`;

export function isUnsafePath(name: string): boolean {
  const n = name.replace(/\\/g, '/');
  if (!n || n.startsWith('/') || /^[A-Za-z]:/.test(n) || n.includes('\0')) return true;
  return n.split('/').some(part => part === '..');
}

function decodeName(bytes: Uint8Array, utf8Flag: boolean): string {
  if (!utf8Flag) {
    // Many tools write UTF-8 names without setting the flag. Accept them when they are valid UTF-8.
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
  }
  return new TextDecoder('utf-8').decode(bytes);
}

// ----- ZIP: read the central directory, expand an entry only when asked -----
function readZip(data: Uint8Array): ArchiveEntry[] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let eocd = -1;
  for (let i = data.length - 22; i >= Math.max(0, data.length - 22 - 65535); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('CORRUPTED_FILE: This ZIP file is damaged or incomplete: its table of contents is missing.');
  let count = view.getUint16(eocd + 10, true);
  let directorySize = view.getUint32(eocd + 12, true);
  let offset = view.getUint32(eocd + 16, true);
  if (count === 0xffff || offset === 0xffffffff || directorySize === 0xffffffff) {
    // ZIP64: the real numbers are in a separate record, found through its locator.
    const locator = eocd - 20;
    if (locator < 0 || view.getUint32(locator, true) !== 0x07064b50) throw new Error('CORRUPTED_FILE: This ZIP file is damaged: its large-file record is missing.');
    const record = Number(view.getBigUint64(locator + 8, true));
    if (record + 56 > data.length || view.getUint32(record, true) !== 0x06064b50) throw new Error('CORRUPTED_FILE: This ZIP file is damaged: its large-file record is unreadable.');
    count = Number(view.getBigUint64(record + 32, true));
    offset = Number(view.getBigUint64(record + 48, true));
  }
  const entries: ArchiveEntry[] = [];
  let at = offset;
  for (let index = 0; index < count; index += 1) {
    if (at + 46 > data.length || view.getUint32(at, true) !== 0x02014b50) throw new Error('CORRUPTED_FILE: This ZIP file is damaged or incomplete: its table of contents is cut short.');
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    let compressedSize = view.getUint32(at + 20, true);
    let size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const externalAttributes = view.getUint32(at + 38, true);
    let localOffset = view.getUint32(at + 42, true);
    let name = decodeName(data.subarray(at + 46, at + 46 + nameLength), (flags & 0x800) !== 0);
    // Extra fields: ZIP64 sizes and the Info-ZIP Unicode path.
    let extra = at + 46 + nameLength;
    const extraEnd = extra + extraLength;
    while (extra + 4 <= extraEnd) {
      const id = view.getUint16(extra, true); const length = view.getUint16(extra + 2, true);
      let field = extra + 4;
      if (id === 0x0001) {
        if (size === 0xffffffff) { size = Number(view.getBigUint64(field, true)); field += 8; }
        if (compressedSize === 0xffffffff) { compressedSize = Number(view.getBigUint64(field, true)); field += 8; }
        if (localOffset === 0xffffffff) localOffset = Number(view.getBigUint64(field, true));
      } else if (id === 0x7075 && length > 5) {
        name = new TextDecoder('utf-8').decode(data.subarray(field + 5, field + length));
      }
      extra += 4 + length;
    }
    const isFolder = name.endsWith('/') || (externalAttributes & 0x10) !== 0 && size === 0;
    const isLink = ((externalAttributes >>> 16) & 0xf000) === 0xa000;
    const encrypted = (flags & 0x1) !== 0;
    const entrySize = size; const entryCompressed = compressedSize; const entryOffset = localOffset; const entryName = name;
    const read = isFolder || isLink || encrypted ? null : () => {
      if (entryOffset + 30 > data.length || view.getUint32(entryOffset, true) !== 0x04034b50) throw new Error(`CORRUPTED_FILE: This ZIP file is damaged: "${entryName}" could not be found inside it.`);
      const start = entryOffset + 30 + view.getUint16(entryOffset + 26, true) + view.getUint16(entryOffset + 28, true);
      if (start + entryCompressed > data.length) throw new Error(`CORRUPTED_FILE: This ZIP file is incomplete: "${entryName}" is cut short.`);
      const body = data.subarray(start, start + entryCompressed);
      if (method === 0) return body.slice();
      if (method !== 8) throw new Error(`UNSUPPORTED_FORMAT: "${entryName}" uses a compression method this tool cannot read (method ${method}).`);
      try {
        // The output buffer has exactly the size the archive declared, so an entry can never expand past it.
        const out = inflateSync(body, { out: new Uint8Array(entrySize) });
        if (out.length !== entrySize) throw new Error('size');
        return out;
      } catch {
        throw new Error(`CORRUPTED_FILE: This ZIP file is damaged: "${entryName}" could not be unpacked.`);
      }
    };
    entries.push({ name, size: isFolder ? 0 : size, compressedSize: isFolder ? 0 : compressedSize, type: isFolder ? 'folder' : isLink ? 'link' : 'file', encrypted, unsafe: isUnsafePath(name), read });
    at = extraEnd + commentLength;
  }
  return entries;
}

// ----- TAR -----
const tarText = (bytes: Uint8Array) => { let end = bytes.indexOf(0); if (end < 0) end = bytes.length; const part = bytes.subarray(0, end); try { return new TextDecoder('utf-8', { fatal: true }).decode(part); } catch { return new TextDecoder('windows-1252').decode(part); } };
function tarNumber(field: Uint8Array): number {
  if (field[0] & 0x80) { let n = 0; for (let i = 1; i < field.length; i += 1) n = n * 256 + field[i]; return n; } // GNU base-256
  const value = parseInt(tarText(field).trim() || '0', 8);
  return Number.isFinite(value) ? value : 0;
}
function tarChecksumOk(header: Uint8Array): boolean {
  let sum = 0;
  for (let i = 0; i < 512; i += 1) sum += i >= 148 && i < 156 ? 32 : header[i];
  return sum === tarNumber(header.subarray(148, 156));
}
export function looksLikeTar(data: Uint8Array): boolean {
  return data.length >= 512 && tarChecksumOk(data.subarray(0, 512)) && data.subarray(0, 512).some(b => b !== 0);
}
function readTar(data: Uint8Array): ArchiveEntry[] {
  const entries: ArchiveEntry[] = [];
  let offset = 0;
  let longName = ''; let paxPath = ''; let paxSize = -1;
  while (offset + 512 <= data.length) {
    const header = data.subarray(offset, offset + 512);
    if (header.every(b => b === 0)) break;
    if (!tarChecksumOk(header)) throw new Error('CORRUPTED_FILE: This TAR archive is damaged: one of its headers does not check out.');
    let size = tarNumber(header.subarray(124, 136));
    const type = header[156] === 0 ? '0' : String.fromCharCode(header[156]);
    const bodyStart = offset + 512;
    const isSpecial = type === 'L' || type === 'K' || type === 'x' || type === 'g' || type === 'X';
    if (isSpecial && bodyStart + size > data.length) throw new Error('CORRUPTED_FILE: This TAR archive is incomplete: it ends in the middle of an entry.');
    if (type === 'L') longName = tarText(data.subarray(bodyStart, bodyStart + size));
    else if (type === 'x' || type === 'X') {
      // pax records look like "<length> key=value\n".
      const records = new TextDecoder('utf-8').decode(data.subarray(bodyStart, bodyStart + size));
      let at = 0;
      while (at < records.length) {
        const space = records.indexOf(' ', at);
        const length = Number(records.slice(at, space));
        if (space < 0 || !Number.isFinite(length) || length <= 0) break;
        // The length counts bytes, so cut by bytes rather than characters.
        const record = new TextDecoder('utf-8').decode(new TextEncoder().encode(records.slice(at)).subarray(0, length));
        const equals = record.indexOf('=');
        const key = record.slice(record.indexOf(' ') + 1, equals); const value = record.slice(equals + 1).replace(/\n$/, '');
        if (key === 'path') paxPath = value;
        else if (key === 'size') paxSize = Number(value);
        at += record.length;
      }
    } else if (!isSpecial) {
      if (paxSize >= 0) size = paxSize;
      const prefix = tarText(header.subarray(345, 500));
      const isUstar = tarText(header.subarray(257, 262)) === 'ustar';
      const shortName = tarText(header.subarray(0, 100));
      const name = paxPath || longName || (isUstar && prefix ? `${prefix}/${shortName}` : shortName);
      longName = ''; paxPath = ''; paxSize = -1;
      const isFile = type === '0' || type === '7';
      const isFolder = type === '5' || (isFile && name.endsWith('/'));
      if (isFile && !isFolder && bodyStart + size > data.length) throw new Error('CORRUPTED_FILE: This TAR archive is incomplete: it ends in the middle of a file.');
      const start = bodyStart; const length = size;
      entries.push({
        name, size: isFile && !isFolder ? size : 0, compressedSize: null,
        type: isFolder ? 'folder' : isFile ? 'file' : type === '1' || type === '2' ? 'link' : 'other',
        encrypted: false, unsafe: isUnsafePath(name),
        read: isFile && !isFolder ? () => data.slice(start, start + length) : null,
      });
      if (!isFile) size = 0;
      if (entries.length > LIMITS.maxEntries * 20) break;
    }
    offset = bodyStart + Math.ceil(size / 512) * 512;
  }
  return entries;
}

// ----- GZIP: expand in pieces and stop as soon as a limit is passed -----
function gunzipLimited(data: Uint8Array): Uint8Array {
  const chunks: Uint8Array[] = [];
  let total = 0;
  let refusal = '';
  // Bytes produced by the current gzip member, checked against the size the file records for it.
  let memberBytes = 0;
  const stream = new Gunzip(chunk => {
    total += chunk.length;
    memberBytes += chunk.length;
    if (total > LIMITS.maxBytes) refusal = `This archive unpacks to more than ${mb(LIMITS.maxBytes)}, which is over the limit of this tool. Nothing was extracted.`;
    else if (total > LIMITS.ratioFloorBytes && total / data.length > LIMITS.maxRatio) refusal = `This archive grows more than ${LIMITS.maxRatio} times when unpacked. That is the pattern of a decompression bomb, so nothing was extracted.`;
    if (refusal) throw new Error(refusal);
    chunks.push(chunk);
  });
  stream.onmember = () => { memberBytes = 0; };
  const STEP = 1024 * 1024;
  try {
    for (let at = 0; at < data.length; at += STEP) stream.push(data.subarray(at, Math.min(data.length, at + STEP)), at + STEP >= data.length);
  } catch (error) {
    if (refusal) throw new Error(refusal);
    throw new Error(`CORRUPTED_FILE: This GZIP file is damaged or incomplete${error instanceof Error && /unexpected EOF/i.test(error.message) ? ': it ends too early' : ''}.`);
  }
  // A gzip member ends with the length of its data. The decoder can miss a cut that happens to fall where it takes
  // the last bytes for that ending, so the recorded length is compared with what actually came out.
  const recorded = data.length >= 18 ? new DataView(data.buffer, data.byteOffset + data.length - 4, 4).getUint32(0, true) : -1;
  if (recorded !== memberBytes >>> 0) throw new Error('CORRUPTED_FILE: This GZIP file is damaged or incomplete: it ends too early.');
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.length; }
  return out;
}
/** The original file name stored in a gzip header, when there is one. */
function gzipStoredName(data: Uint8Array): string {
  if (data.length < 10 || !(data[3] & 8)) return '';
  let at = 10;
  if (data[3] & 4) at += 2 + (data[at] | (data[at + 1] << 8));
  let end = at;
  while (end < data.length && data[end] !== 0) end += 1;
  const bytes = data.subarray(at, end);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

/** Opens an archive by what its bytes say it is, not by its file name. */
export function openArchive(data: Uint8Array, fileName: string): Archive {
  let kind: ArchiveKind; let entries: ArchiveEntry[];
  const isZip = data.length >= 4 && data[0] === 0x50 && data[1] === 0x4b && (data[2] === 3 || data[2] === 5) && (data[3] === 4 || data[3] === 6);
  if (isZip) { kind = 'zip'; entries = readZip(data); }
  else if (data.length >= 2 && data[0] === 0x1f && data[1] === 0x8b) {
    const inner = gunzipLimited(data);
    if (looksLikeTar(inner)) { kind = 'tar.gz'; entries = readTar(inner); }
    else {
      kind = 'gzip';
      const stored = gzipStoredName(data).split(/[\\/]/).pop() ?? '';
      const fallback = fileName.replace(/\.(gz|gzip)$/i, '').replace(/\.tgz$/i, '.tar') || 'file';
      entries = [{ name: stored || (fallback === fileName ? `${fileName}.out` : fallback), size: inner.length, compressedSize: data.length, type: 'file', encrypted: false, unsafe: false, read: () => inner }];
    }
  } else if (looksLikeTar(data)) { kind = 'tar'; entries = readTar(data); }
  else if (data.length >= 6 && data[0] === 0x37 && data[1] === 0x7a && data[2] === 0xbc && data[3] === 0xaf) throw new Error('UNSUPPORTED_FORMAT: This is a 7z archive. This tool opens ZIP, TAR, GZ and TGZ only.');
  else if (data.length >= 7 && data[0] === 0x52 && data[1] === 0x61 && data[2] === 0x72 && data[3] === 0x21) throw new Error('UNSUPPORTED_FORMAT: This is a RAR archive. This tool opens ZIP, TAR, GZ and TGZ only.');
  else throw new Error('UNSUPPORTED_FORMAT: This file is not a ZIP, TAR, GZ or TGZ archive, whatever its name says.');

  const files = entries.filter(e => e.type === 'file');
  const totalSize = files.reduce((n, e) => n + e.size, 0);
  const problems: string[] = [];
  if (entries.length > LIMITS.maxEntries) problems.push(`This archive has ${entries.length.toLocaleString('en-US')} entries. The limit is ${LIMITS.maxEntries.toLocaleString('en-US')}.`);
  if (totalSize > LIMITS.maxBytes) problems.push(`This archive unpacks to ${mb(totalSize)}. The limit is ${mb(LIMITS.maxBytes)}.`);
  if (totalSize > LIMITS.ratioFloorBytes && totalSize / Math.max(1, data.length) > LIMITS.maxRatio) problems.push(`This archive grows ${Math.round(totalSize / Math.max(1, data.length)).toLocaleString('en-US')} times when unpacked (${mb(totalSize)} in total). That is the pattern of a decompression bomb.`);
  const unsafe = entries.filter(e => e.unsafe);
  if (unsafe.length) problems.push(`UNSAFE_PATH: "${unsafe[0].name.slice(0, 120)}" points outside the folder the archive is unpacked into${unsafe.length > 1 ? ` (and ${unsafe.length - 1} more like it)` : ''}.`);
  const encrypted = files.filter(e => e.encrypted);
  if (encrypted.length) problems.push(`${encrypted.length === files.length ? 'This archive is' : `${encrypted.length} files in this archive are`} locked with a password. Locked ZIP files cannot be unpacked here.`);
  return { kind, entries, totalSize, problems };
}
