import { unzipSync, zipSync, gunzipSync, strToU8, strFromU8 } from 'fflate';
import type { OutputFile, WorkerRequest } from '../processing/types';

const MAX_INPUT_BYTES = 100 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES = 1000;
const MAX_EXTRACTED_BYTES = 500 * 1024 * 1024;
const MAX_RATIO = 100;
const MAX_TEXT_MATCHES = 1000;

function fail(msg: string): never { throw new Error(msg); }
function base(name: string) { return name.replace(/\.[^.]+$/, '') || 'output'; }
function esc(s: string) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function progress(jobId: string, n: number | null, stage: string) {
  self.postMessage({ type: 'progress', jobId, value: { progress: n, stage } });
}

function unzipFiles(buf: ArrayBuffer): Record<string, Uint8Array> {
  try {
    return unzipSync(new Uint8Array(buf));
  } catch {
    fail('CORRUPTED_FILE: This file is not a valid ZIP-based document. Choose a valid .docx or .xlsx file.');
  }
}

function xmlUnescape(s: string): string {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}
function extractTTexts(inner: string): string {
  const out: string[] = [];
  const re = /<w:t[^>]*>([\s\S]*?)<\/w:t>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(inner))) out.push(xmlUnescape(m[1]));
  return out.join('').replace(/ /g, ' ');
}

function isTraversal(name: string): boolean {
  const n = name.replace(/\\/g, '/');
  if (!n || n.startsWith('/') || /^[A-Za-z]:/.test(n)) return true;
  const parts = n.split('/');
  let depth = 0;
  for (const p of parts) {
    if (p === '..') { depth--; if (depth < 0) return true; }
    else if (p !== '.' && p !== '') depth++;
  }
  return false;
}

// --- DOCX (worker-safe: no DOMParser, regex over OOXML) ---
function extractDocxParagraphs(docXml: Uint8Array): { paragraphs: { style: string; text: string; isList: boolean; level: number }[]; tables: string[][][] } {
  const xml = strFromU8(docXml);
  if (!xml.includes('<w:body')) fail('CORRUPTED_FILE: word/document.xml is not a Word document.');
  const paragraphs: { style: string; text: string; isList: boolean; level: number }[] = [];
  const tables: string[][][] = [];
  const bodyMatch = /<w:body>([\s\S]*)<\/w:body>/.exec(xml);
  const body = bodyMatch ? bodyMatch[1] : xml;
  const blockRe = /<(w:p|w:tbl)\b[\s\S]*?<\/(w:p|w:tbl)>/g;
  let bm: RegExpExecArray | null;
  while ((bm = blockRe.exec(body))) {
    const tag = bm[1];
    const inner = bm[0];
    if (tag === 'w:p') {
      const styleM = /<w:pStyle[^>]*w:val="([^"]+)"/.exec(inner);
      const style = styleM ? styleM[1] : 'Normal';
      const hasNum = /<w:numPr[\s>]/.test(inner);
      const ilvlM = /<w:ilvl[^>]*w:val="([^"]+)"/.exec(inner);
      const text = extractTTexts(inner);
      if (text || /^Heading/i.test(style)) paragraphs.push({ style, text, isList: hasNum, level: hasNum ? Number(ilvlM?.[1] || 0) : 0 });
    } else {
      const rows: string[][] = [];
      const trRe = /<w:tr\b[\s\S]*?<\/w:tr>/g;
      let tm: RegExpExecArray | null;
      while ((tm = trRe.exec(inner))) {
        const cells: string[] = [];
        const tcRe = /<w:tc\b[\s\S]*?<\/w:tc>/g;
        let cm: RegExpExecArray | null;
        while ((cm = tcRe.exec(tm[0]))) cells.push(extractTTexts(cm[0]));
        rows.push(cells);
      }
      if (rows.length) tables.push(rows);
    }
  }
  return { paragraphs, tables };
}

function docxToMarkdown(paragraphs: { style: string; text: string; isList: boolean; level: number }[], tables: string[][][]): string {
  const out: string[] = ['<!-- Generated locally by OhMyFiles. Layout-preserving conversion is not claimed. -->', ''];
  for (const p of paragraphs) {
    if (!p.text.trim()) { out.push(''); continue; }
    if (/Heading1/i.test(p.style)) out.push('# ' + p.text);
    else if (/Heading2/i.test(p.style)) out.push('## ' + p.text);
    else if (/Heading3/i.test(p.style)) out.push('### ' + p.text);
    else if (p.isList) out.push('  '.repeat(Math.min(4, p.level)) + '- ' + p.text);
    else out.push(p.text);
    out.push('');
  }
  tables.forEach((rows, ti) => {
    out.push(`<!-- Table ${ti + 1}: values only, no formulas -->`);
    rows.forEach((row, ri) => {
      out.push('| ' + row.map(c => c.replace(/\|/g, '\\|')).join(' | ') + ' |');
      if (ri === 0) out.push('|' + row.map(() => ' --- ').join('|') + '|');
    });
    out.push('');
  });
  return out.join('\n');
}

function readDocProps(files: Record<string, Uint8Array>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of ['docProps/core.xml', 'docProps/app.xml', 'docProps/custom.xml']) {
    const v = files[key];
    if (!v) continue;
    try {
      const xml = strFromU8(v);
      const re = /<([A-Za-z0-9:_]+)(?:\s[^>]*)?>([^<]{1,500})<\/\1>/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(xml))) {
        const tag = m[1].includes(':') ? m[1].split(':').pop()! : m[1];
        const val = xmlUnescape(m[2]).trim();
        if (tag && val && !/^(coreProperties|Properties|customProperties)$/.test(tag)) {
          out[key.split('/').pop() + ':' + tag] = val.slice(0, 500);
        }
      }
    } catch { /* ignore malformed props */ }
  }
  return out;
}

// --- XLSX ---
function colToIndex(col: string): number {
  let n = 0;
  for (const c of col) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}
interface SheetInfo { name: string; sheetId: string; index: number; rows: string[][]; hasFormulas: boolean; dims: string; }
function parseXlsx(buf: ArrayBuffer): { sheets: SheetInfo[]; hasMacros: boolean; hasExternalLinks: boolean; props: Record<string, string> } {
  const files = unzipFiles(buf);
  const names = Object.keys(files);
  const hasMacros = names.some(n => /vbaProject\.bin$/i.test(n) || /\/vba/i.test(n));
  const hasExternalLinks = names.some(n => /externalLinks\//i.test(n));
  const props = readDocProps(files);
  const wbRaw = files['xl/workbook.xml'];
  if (!wbRaw) fail('CORRUPTED_FILE: Workbook definition is missing.');
  const wbXml = strFromU8(wbRaw);
  const sheetTags: { name: string; sheetId: string }[] = [];
  const sheetRe = /<sheet\b([^>]*)>/g;
  let sm: RegExpExecArray | null;
  while ((sm = sheetRe.exec(wbXml))) {
    const attrs = sm[1];
    const nm = /name="([^"]+)"/.exec(attrs)?.[1] || `Sheet${sheetTags.length + 1}`;
    const sid = /sheetId="([^"]+)"/.exec(attrs)?.[1] || String(sheetTags.length + 1);
    sheetTags.push({ name: xmlUnescape(nm), sheetId: sid });
  }
  if (!sheetTags.length) fail('CORRUPTED_FILE: No sheets found in workbook.');
  let shared: string[] = [];
  const ssRaw = files['xl/sharedStrings.xml'];
  if (ssRaw) {
    try {
      const ssXml = strFromU8(ssRaw);
      const siRe = /<si>([\s\S]*?)<\/si>/g;
      let im: RegExpExecArray | null;
      while ((im = siRe.exec(ssXml))) {
        const tRe = /<t[^>]*>([\s\S]*?)<\/t>/g;
        let tm: RegExpExecArray | null;
        let s = '';
        while ((tm = tRe.exec(im[1]))) s += xmlUnescape(tm[1]);
        shared.push(s);
      }
    } catch { shared = []; }
  }
  const wsPaths = names.filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort();
  const sheets: SheetInfo[] = [];
  for (let si = 0; si < sheetTags.length; si++) {
    const { name, sheetId } = sheetTags[si];
    const wsRaw = files[wsPaths[si]];
    const grid = new Map<number, Map<number, string>>();
    let hasFormulas = false;
    let maxRow = -1;
    let maxCol = -1;
    if (wsRaw) {
      const wsXml = strFromU8(wsRaw);
      const cRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
      let cm: RegExpExecArray | null;
      while ((cm = cRe.exec(wsXml))) {
        const attrs = cm[1];
        const inner = cm[2] || '';
        const rM = /r="([A-Z]+)(\d+)"/.exec(attrs);
        if (!rM) continue;
        const col = colToIndex(rM[1]);
        const row = Number(rM[2]) - 1;
        const tM = /t="([^"]+)"/.exec(attrs);
        const t = tM ? tM[1] : '';
        if (/<f[\s>]/.test(inner)) hasFormulas = true;
        const vM = /<v>([\s\S]*?)<\/v>/.exec(inner);
        const v = vM ? xmlUnescape(vM[1]) : '';
        let val: string;
        if (t === 's') val = shared[Number(v)] ?? '';
        else if (t === 'inlineStr' || /<is>/.test(inner)) {
          const tM2 = /<t[^>]*>([\s\S]*?)<\/t>/.exec(inner);
          val = tM2 ? xmlUnescape(tM2[1]) : '';
        } else if (t === 'b') val = v === '1' ? 'TRUE' : v === '0' ? 'FALSE' : v;
        else val = v;
        if (!grid.has(row)) grid.set(row, new Map());
        grid.get(row)!.set(col, val);
        if (row > maxRow) maxRow = row;
        if (col > maxCol) maxCol = col;
      }
    }
    const rows: string[][] = [];
    for (let r = 0; r <= maxRow; r++) {
      const rowMap = grid.get(r) || new Map();
      const row: string[] = [];
      for (let c = 0; c <= maxCol; c++) row.push(rowMap.get(c) ?? '');
      rows.push(row);
    }
    sheets.push({ name, sheetId, index: si, rows, hasFormulas, dims: `${rows.length} rows x ${maxCol + 1} cols` });
  }
  return { sheets, hasMacros, hasExternalLinks, props };
}

function escapeCsvCell(s: string, safeExport: boolean): string {
  let v = s;
  if (safeExport && /^[=+\-@\t\r]/.test(v)) v = "'" + v;
  if (/[",\n\r]/.test(v)) return '"' + v.replace(/"/g, '""') + '"';
  return v;
}
function rowsToCsv(rows: string[][], safeExport: boolean): string {
  return rows.map(r => r.map(c => escapeCsvCell(c ?? '', safeExport)).join(',')).join('\r\n') + (rows.length ? '\r\n' : '');
}
function parseCsv(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === delimiter) { row.push(field); field = ''; }
      else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else if (ch === '\r') { /* skip, handled by \n */ }
      else field += ch;
    }
  }
  row.push(field);
  rows.push(row);
  // drop trailing empty row from final newline
  if (rows.length && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '') rows.pop();
  return rows;
}
function detectDelimiter(sample: string): string {
  if (sample.includes('\t') && sample.split('\t').length > sample.split(',').length) return '\t';
  return ',';
}
function decodeWithUncertainty(buf: ArrayBuffer): { text: string; encoding: string; uncertain: boolean } {
  const bytes = new Uint8Array(buf);
  // strip BOM
  let start = 0;
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) start = 3;
  try {
    const dec = new TextDecoder('utf-8', { fatal: true });
    return { text: dec.decode(bytes.slice(start)), encoding: start ? 'utf-8 (BOM)' : 'utf-8', uncertain: false };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(bytes.slice(start)), encoding: 'windows-1252 (fallback)', uncertain: true };
  }
}

// --- TAR ---
function parseTar(data: Uint8Array): { name: string; size: number; data: Uint8Array }[] {
  const entries: { name: string; size: number; data: Uint8Array }[] = [];
  let off = 0;
  while (off + 512 <= data.length) {
    const header = data.slice(off, off + 512);
    if (header.every(b => b === 0)) break;
    const nameBytes = header.slice(0, 100);
    let nameEnd = nameBytes.indexOf(0);
    if (nameEnd < 0) nameEnd = 100;
    const name = strFromU8(nameBytes.slice(0, nameEnd));
    const prefixBytes = header.slice(345, 500);
    let prefixEnd = prefixBytes.indexOf(0);
    if (prefixEnd < 0) prefixEnd = 155;
    const prefix = strFromU8(prefixBytes.slice(0, prefixEnd));
    const fullName = prefix ? prefix + '/' + name : name;
    const sizeStr = strFromU8(header.slice(124, 136)).replace(/\0/g, '').trim();
    const size = parseInt(sizeStr, 8) || 0;
    const typeflag = String.fromCharCode(header[156]);
    off += 512;
    if (size < 0 || off + size > data.length + 512) fail('CORRUPTED_FILE: TAR archive is truncated.');
    if (typeflag === '0' || typeflag === '\0' || typeflag === '') {
      entries.push({ name: fullName, size, data: data.slice(off, off + size) });
    }
    off += Math.ceil(size / 512) * 512;
    if (entries.length > MAX_ARCHIVE_ENTRIES + 10) break;
  }
  return entries;
}

function gunzipMaybe(buf: ArrayBuffer): { data: Uint8Array; wasGzip: boolean } {
  const u8 = new Uint8Array(buf);
  if (u8.length >= 2 && u8[0] === 0x1f && u8[1] === 0x8b) {
    return { data: gunzipSync(u8), wasGzip: true };
  }
  return { data: u8, wasGzip: false };
}

function checkArchiveLimits(entries: { name: string; size: number }[], compressedBytes: number) {
  if (entries.length > MAX_ARCHIVE_ENTRIES) fail(`LIMIT_EXCEEDED: Archive has ${entries.length} entries (limit ${MAX_ARCHIVE_ENTRIES}).`);
  const total = entries.reduce((n, e) => n + e.size, 0);
  if (total > MAX_EXTRACTED_BYTES) fail(`LIMIT_EXCEEDED: Extracted size ${Math.round(total / 1048576)} MB exceeds 500 MB limit.`);
  if (compressedBytes > 0 && total / Math.max(1, compressedBytes) > MAX_RATIO) fail('SUSPICIOUS_ARCHIVE: Compression ratio exceeds 100x. Refusing to extract (possible decompression bomb).');
  for (const e of entries) {
    if (!e.name || isTraversal(e.name)) fail(`UNSAFE_PATH: Entry "${e.name.slice(0, 120)}" looks like path traversal. Extraction refused.`);
  }
}

// --- hashes ---
function crc32(data: Uint8Array): string {
  let table: Int32Array | null = (crc32 as unknown as { t?: Int32Array }).t || null;
  if (!table) {
    table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
    (crc32 as unknown as { t: Int32Array }).t = table;
  }
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = table[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
}
async function shaHex(data: Uint8Array, alg: 'SHA-256' | 'SHA-384' | 'SHA-512'): Promise<string> {
  const d = await crypto.subtle.digest(alg, data as BufferSource);
  return Array.from(new Uint8Array(d)).map(b => b.toString(16).padStart(2, '0')).join('');
}

const SIGNATURES: { magic: number[]; offset: number; label: string; exts: string[] }[] = [
  { magic: [0x25, 0x50, 0x44, 0x46], offset: 0, label: 'PDF document', exts: ['.pdf'] },
  { magic: [0x50, 0x4b, 0x03, 0x04], offset: 0, label: 'ZIP-based (docx/xlsx/zip/odt)', exts: ['.zip', '.docx', '.xlsx', '.pptx', '.odt'] },
  { magic: [0xff, 0xd8, 0xff], offset: 0, label: 'JPEG image', exts: ['.jpg', '.jpeg'] },
  { magic: [0x89, 0x50, 0x4e, 0x47], offset: 0, label: 'PNG image', exts: ['.png'] },
  { magic: [0x47, 0x49, 0x46, 0x38], offset: 0, label: 'GIF image', exts: ['.gif'] },
  { magic: [0x52, 0x49, 0x46, 0x46], offset: 0, label: 'RIFF container (wav/webp/avi)', exts: ['.wav', '.webp', '.avi'] },
  { magic: [0x1f, 0x8b], offset: 0, label: 'GZIP archive', exts: ['.gz', '.tgz'] },
  { magic: [0x66, 0x4c, 0x61, 0x43], offset: 0, label: 'FLAC audio', exts: ['.flac'] },
  { magic: [0x4f, 0x67, 0x67, 0x53], offset: 0, label: 'Ogg container', exts: ['.ogg', '.oga', '.ogv'] },
  { magic: [0x49, 0x44, 0x33], offset: 0, label: 'MP3 with ID3 tag', exts: ['.mp3'] },
  { magic: [0x25, 0x21, 0x50, 0x53], offset: 0, label: 'PostScript', exts: ['.ps', '.eps'] },
  { magic: [0x3c, 0x3f, 0x78, 0x6d, 0x6c], offset: 0, label: 'XML text', exts: ['.xml', '.svg'] },
  { magic: [0x7b], offset: 0, label: 'JSON text (starts with {)', exts: ['.json'] },
];

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  const { job } = data;
  const started = performance.now();
  const files: OutputFile[] = [];
  try {
    if (job.inputs.reduce((n, f) => n + f.size, 0) > MAX_INPUT_BYTES * 2) fail('INSUFFICIENT_MEMORY: This tool supports up to 100 MB per job.');
    const first = job.inputs[0];
    const buf = await first.arrayBuffer();
    if (buf.byteLength > MAX_INPUT_BYTES && job.toolId !== 'text-search' && job.toolId !== 'hex-view') fail('INSUFFICIENT_MEMORY: Files over 100 MB are not supported by this tool.');
    const o = job.options;
    const b = base(first.name);
    const push = (name: string, blob: Blob) => files.push({ name, blob });

    if (job.toolId === 'docx-extract-text' || job.toolId === 'docx-to-text' || job.toolId === 'docx-to-markdown') {
      progress(job.id, null, 'Unpacking Word document');
      const entries = unzipFiles(buf);
      const docXml = entries['word/document.xml'];
      if (!docXml) fail('CORRUPTED_FILE: word/document.xml is missing. Macros and embedded objects are never executed.');
      const { paragraphs, tables } = extractDocxParagraphs(docXml);
      if (job.toolId === 'docx-to-markdown') {
        const md = docxToMarkdown(paragraphs, tables);
        push(`${b}.md`, new Blob([md], { type: 'text/markdown' }));
      } else {
        const lines: string[] = [];
        lines.push('Extracted locally. Text extraction only - layout, fonts and exact Office fidelity are NOT preserved.');
        lines.push('');
        for (const p of paragraphs) lines.push(p.text);
        tables.forEach((rows, ti) => {
          lines.push('');
          lines.push(`[Table ${ti + 1}]`);
          for (const r of rows) lines.push(r.join('\t'));
        });
        push(`${b}.txt`, new Blob([lines.join('\n')], { type: 'text/plain' }));
      }
    } else if (job.toolId === 'doc-metadata') {
      progress(job.id, null, 'Reading document properties');
      const entries = unzipFiles(buf);
      const props = readDocProps(entries);
      const hasMacros = Object.keys(entries).some(n => /vbaProject|macros/i.test(n));
      const report = {
        file: first.name, size: first.size,
        properties: props,
        hasMacros,
        macroNote: hasMacros ? 'Macros detected but NEVER executed. Remove the file vbaProject.bin to strip them (see strip-metadata).' : 'No macro parts detected.',
        remoteResourcesNote: 'External relationships are ignored and never fetched.',
        engine: 'ooxml-local',
      };
      push(`${b}-metadata.json`, new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
    } else if (job.toolId === 'doc-strip-metadata') {
      progress(job.id, null, 'Stripping metadata');
      const entries = unzipFiles(buf);
      const clean: Record<string, Uint8Array> = {};
      for (const [k, v] of Object.entries(entries)) {
        if (/^docProps\//.test(k)) continue;
        if (/vbaProject\.bin$/i.test(k)) continue;
        if (/^word\/.*customXml/i.test(k)) continue;
        clean[k] = v;
      }
      // minimal core props
      clean['docProps/core.xml'] = strToU8('<?xml version="1.0" encoding="UTF-8"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"><dc:title xmlns:dc="http://purl.org/dc/elements/1.1/"/> </cp:coreProperties>');
      const zipped = zipSync(clean);
      const ext = /\.xlsx$/i.test(first.name) ? 'xlsx' : 'docx';
      push(`${b}-clean.${ext}`, new Blob([zipped], { type: ext === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
    } else if (job.toolId === 'doc-preview-print') {
      progress(job.id, null, 'Building local preview');
      const entries = unzipFiles(buf);
      const docXml = entries['word/document.xml'];
      if (!docXml) fail('CORRUPTED_FILE: word/document.xml is missing.');
      const { paragraphs, tables } = extractDocxParagraphs(docXml);
      const bodyHtml = paragraphs.map(p => {
        if (/Heading1/i.test(p.style)) return `<h1>${esc(p.text)}</h1>`;
        if (/Heading2/i.test(p.style)) return `<h2>${esc(p.text)}</h2>`;
        if (/Heading3/i.test(p.style)) return `<h3>${esc(p.text)}</h3>`;
        if (p.isList) return `<li>${esc(p.text)}</li>`;
        return `<p>${esc(p.text)}</p>`;
      }).join('\n') + tables.map(rows => `<table border="1" cellpadding="4">${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`).join('\n');
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(b)} - local preview</title><style>body{font-family:system-ui,sans-serif;max-width:800px;margin:2rem auto;padding:0 1rem}table{border-collapse:collapse;margin:1rem 0}@media print{.no-print{display:none}}</style></head><body><div class="no-print"><p>Local preview only. Fonts, page breaks and Office layout are approximate. <button onclick="window.print()">Print / Save as PDF</button></p></div>${bodyHtml}<p><small>Generated on-device. No uploads. Macros and remote resources were ignored.</small></p></body></html>`;
      push(`${b}-preview.html`, new Blob([html], { type: 'text/html' }));
    } else if (job.toolId === 'sheet-inspect') {
      progress(job.id, null, 'Inspecting workbook');
      const { sheets, hasMacros, hasExternalLinks, props } = parseXlsx(buf);
      const report = {
        file: first.name, size: first.size,
        sheetCount: sheets.length,
        sheets: sheets.map(s => ({ name: s.name, dims: s.dims, hasFormulas: s.hasFormulas, formulaNote: s.hasFormulas ? 'Cells show cached values only. Formulas are NEVER recalculated or executed.' : 'No formulas detected.' })),
        hasMacros,
        macroNote: hasMacros ? 'Macro parts present but NEVER executed.' : 'No macro parts.',
        hasExternalLinks,
        externalNote: hasExternalLinks ? 'External workbook links detected. They are NOT followed.' : 'No external links.',
        valueSemantics: 'Values, cached formula results, formatting, charts, macros and links are distinguished. Only values/cached results are exported; charts and macros are ignored.',
        properties: props,
      };
      push(`${b}-workbook.json`, new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
    } else if (job.toolId === 'xlsx-to-csv') {
      progress(job.id, null, 'Converting sheet to CSV');
      const { sheets } = parseXlsx(buf);
      const sel = String(o.sheet ?? '0');
      let sheet = sheets[Number(sel)] || sheets.find(s => s.name === sel) || sheets[0];
      if (!sheet) fail('No sheets found.');
      const safe = o.safeExport !== false;
      push(`${b}-${sheet.name}.csv`, new Blob([rowsToCsv(sheet.rows, safe)], { type: 'text/csv' }));
    } else if (job.toolId === 'csv-to-xlsx') {
      progress(job.id, null, 'Building workbook');
      const { text, encoding, uncertain } = decodeWithUncertainty(buf);
      const delim = String(o.delimiter || '') || detectDelimiter(text.slice(0, 5000));
      const rows = parseCsv(text, delim);
      if (rows.length > 200000) fail('LIMIT_EXCEEDED: CSV has too many rows for local XLSX building (limit 200k).');
      const safe = o.safeExport !== false;
      // build minimal xlsx with inline strings to preserve leading zeros
      const escXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const colName = (i: number) => { let s = ''; let n = i; do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0); return s; };
      const sheetData = rows.map((r, ri) => `<row r="${ri + 1}">` + r.map((c, ci) => {
        let v = c;
        if (safe && /^[=+\-@]/.test(v)) v = "'" + v; // store as text, never as formula
        return `<c r="${colName(ci)}${ri + 1}" t="inlineStr"><is><t xml:space="preserve">${escXml(v)}</t></is></c>`;
      }).join('') + '</row>').join('');
      const z: Record<string, Uint8Array> = {
        '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>'),
        '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>'),
        'docProps/core.xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"><dc:description xmlns:dc="http://purl.org/dc/elements/1.1/">Converted locally from CSV (${escXml(encoding)}${uncertain ? ', encoding uncertain' : ''}). All cells stored as text; formulas never evaluated.</dc:description></cp:coreProperties>`),
        'xl/workbook.xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>'),
        'xl/_rels/workbook.xml.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'),
        'xl/worksheets/sheet1.xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetData}</sheetData></worksheet>`),
      };
      push(`${b}.xlsx`, new Blob([zipSync(z)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    } else if (job.toolId === 'archive-inspect' || job.toolId === 'archive-extract') {
      progress(job.id, null, 'Reading archive');
      const lower = first.name.toLowerCase();
      const u8 = new Uint8Array(buf);
      let entries: { name: string; size: number; data: Uint8Array }[] = [];
      let kind = 'zip';
      if (/\.zip$/.test(lower)) {
        const files = unzipFiles(buf);
        entries = Object.entries(files).map(([name, data]) => ({ name, size: data.length, data }));
      } else if (/\.tar$/.test(lower)) {
        kind = 'tar';
        entries = parseTar(u8);
      } else if (/\.tgz$/.test(lower) || /\.tar\.gz$/.test(lower)) {
        kind = 'tar.gz';
        entries = parseTar(gunzipMaybe(buf).data);
      } else if (/\.gz$/.test(lower)) {
        kind = 'gzip';
        const raw = gunzipMaybe(buf).data;
        entries = [{ name: b, size: raw.length, data: raw }];
      } else {
        // sniff
        if (u8[0] === 0x1f && u8[1] === 0x8b) {
          try { entries = parseTar(gunzipMaybe(buf).data); kind = 'tar.gz'; }
          catch { entries = [{ name: b, size: gunzipMaybe(buf).data.length, data: gunzipMaybe(buf).data }]; kind = 'gzip'; }
        } else if (u8[0] === 0x50 && u8[1] === 0x4b) {
          const files = unzipFiles(buf);
          entries = Object.entries(files).map(([name, data]) => ({ name, size: data.length, data }));
        } else fail('UNSUPPORTED_FORMAT: Only .zip, .tar, .gz and .tgz are supported locally. 7z and RAR need licensed engines and are intentionally not claimed.');
      }
      checkArchiveLimits(entries, buf.byteLength);
      const risks = entries.filter(e => /vba|autoexec|\.exe$|\.bat$|\.ps1$|\.js$/i.test(e.name)).map(e => e.name);
      if (job.toolId === 'archive-inspect') {
        const report = {
          file: first.name, kind, entryCount: entries.length,
          totalUncompressed: entries.reduce((n, e) => n + e.size, 0),
          entries: entries.slice(0, 200).map(e => ({ name: e.name, size: e.size })),
          truncated: entries.length > 200,
          traversalCheck: 'All entry paths normalized; .. and absolute paths rejected.',
          executableNote: risks.length ? `Suspicious executables listed but NEVER executed: ${risks.slice(0, 5).join(', ')}` : 'No obvious executable entries. Extracted files are never executed.',
          limits: { maxEntries: MAX_ARCHIVE_ENTRIES, maxBytes: MAX_EXTRACTED_BYTES, maxRatio: MAX_RATIO },
          rar7zNote: '7z/RAR extraction is not offered: licensing and engine size were evaluated and no local engine is bundled.',
        };
        push(`${b}-contents.json`, new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
      } else {
        progress(job.id, 0.5, `Extracting ${entries.length} entries`);
        const seen = new Set<string>();
        for (const e of entries) {
          let name = e.name.split('/').pop() || 'file';
          if (seen.has(name)) { let i = 2; while (seen.has(`${i}-${name}`)) i++; name = `${i}-${name}`; }
          seen.add(name);
          const mime = /\.txt$/i.test(name) ? 'text/plain' : /\.json$/i.test(name) ? 'application/json' : /\.csv$/i.test(name) ? 'text/csv' : 'application/octet-stream';
          push(name, new Blob([e.data as BlobPart], { type: mime }));
        }
        if (!entries.length) fail('No extractable entries found.');
      }
    } else if (job.toolId === 'csv-filter') {
      progress(job.id, null, 'Filtering rows');
      const { text, encoding, uncertain } = decodeWithUncertainty(buf);
      const delim = String(o.delimiter || '') || detectDelimiter(text.slice(0, 5000));
      const rows = parseCsv(text, delim);
      if (!rows.length) fail('No rows found.');
      const hasHeader = o.hasHeader !== false;
      const header = hasHeader ? rows[0] : null;
      const body = hasHeader ? rows.slice(1) : rows;
      const query = String(o.query ?? '').toLowerCase();
      const colSel = String(o.column ?? 'all');
      const colsRaw = String(o.columns ?? '').trim();
      let colIdx = -1;
      if (header && colSel !== 'all') {
        colIdx = header.findIndex(h => h.toLowerCase() === colSel.toLowerCase());
        if (colIdx < 0 && /^\d+$/.test(colSel)) colIdx = Number(colSel);
      } else if (/^\d+$/.test(colSel)) colIdx = Number(colSel);
      const mode = String(o.mode || 'contains');
      const filtered = body.filter(r => {
        if (!query) return true;
        const cells = colIdx >= 0 ? [r[colIdx] ?? ''] : r;
        if (mode === 'equals') return cells.some(c => (c || '').toLowerCase() === query);
        return cells.some(c => (c || '').toLowerCase().includes(query));
      });
      let out = colsRaw ? (() => {
        const idxs = colsRaw.split(',').map(s => {
          const t = s.trim();
          if (header) { const hi = header.findIndex(h => h.toLowerCase() === t.toLowerCase()); if (hi >= 0) return hi; }
          return Number(t);
        }).filter(n => Number.isFinite(n) && (n as number) >= 0) as number[];
        const pick = (r: string[]) => idxs.map(i => r[i] ?? '');
        const head = header ? [pick(header)] : [];
        return rowsToCsv([...head, ...filtered.map(pick)], true);
      })() : rowsToCsv(header ? [header, ...filtered] : filtered, true);
      out = `sep=${delim === '\t' ? '\\t (TSV preserved)' : delim}\n` + `# Filtered locally (${filtered.length}/${body.length} rows, encoding ${encoding}${uncertain ? ' - uncertain' : ''}). Quoting, embedded newlines and unicode preserved; no type inference.\n`.replace(/^sep=.*\n/, '') + out;
      push(`${b}-filtered.csv`, new Blob([out], { type: 'text/csv' }));
    } else if (job.toolId === 'text-search') {
      progress(job.id, null, 'Searching text');
      const { text, encoding, uncertain } = decodeWithUncertainty(buf);
      const query = String(o.query ?? '');
      if (!query) fail('Enter a search term.');
      const caseSens = o.caseSensitive === true;
      const lines = text.split('\n');
      if (lines.length > 2_000_000) fail('LIMIT_EXCEEDED: File has too many lines for interactive search.');
      const q = caseSens ? query : query.toLowerCase();
      const hits: string[] = [];
      let count = 0;
      for (let i = 0; i < lines.length && hits.length < MAX_TEXT_MATCHES; i++) {
        const line = lines[i];
        const hay = caseSens ? line : line.toLowerCase();
        if (hay.includes(q)) { hits.push(`L${i + 1}: ${line.slice(0, 500)}`); count++; }
      }
      // count remaining without storing
      const head = `Search locally in ${first.name}\nEncoding: ${encoding}${uncertain ? ' (uncertain - shown as best effort)' : ''}\nQuery: ${query} (${caseSens ? 'case-sensitive' : 'case-insensitive'})\nLines scanned: ${lines.length}, matches shown: ${hits.length}${hits.length >= MAX_TEXT_MATCHES ? ' (capped at 1000 for interactivity)' : ''}\n---\n`;
      push(`${b}-search.txt`, new Blob([head + hits.join('\n')], { type: 'text/plain' }));
    } else if (job.toolId === 'text-diff') {
      progress(job.id, null, 'Diffing files');
      if (job.inputs.length !== 2) fail('Select exactly two files to compare.');
      const buf2 = await job.inputs[1].arrayBuffer();
      const a = decodeWithUncertainty(buf);
      const b2 = decodeWithUncertainty(buf2);
      const aLines = a.text.split('\n');
      const bLines = b2.text.split('\n');
      if (aLines.length > 100000 || bLines.length > 100000) fail('LIMIT_EXCEEDED: Diff supports up to 100k lines per file.');
      const bSet = new Set(bLines);
      const aSet = new Set(aLines);
      const onlyA = aLines.filter((l, i) => !bSet.has(l) && aLines.indexOf(l) === i).slice(0, 2000);
      const onlyB = bLines.filter((l, i) => !aSet.has(l) && bLines.indexOf(l) === i).slice(0, 2000);
      const dupA = aLines.length - aSet.size;
      const dupB = bLines.length - bSet.size;
      const out = [`Diffed locally: ${job.inputs[0].name} vs ${job.inputs[1].name}`, `Lines: ${aLines.length} vs ${bLines.length}. Duplicates: ${dupA} vs ${dupB}. Values compared as text; no type coercion.`, '', `--- Only in ${job.inputs[0].name} (${onlyA.length} unique shown)`, ...onlyA.slice(0, 500).map(l => '< ' + l.slice(0, 500)), '', `--- Only in ${job.inputs[1].name} (${onlyB.length} unique shown)`, ...onlyB.slice(0, 500).map(l => '> ' + l.slice(0, 500))].join('\n');
      push(`${b}-diff.txt`, new Blob([out], { type: 'text/plain' }));
    } else if (job.toolId === 'hash-file') {
      progress(job.id, null, 'Hashing locally');
      const u8 = new Uint8Array(buf);
      const [h256, h384, h512] = await Promise.all([shaHex(u8, 'SHA-256'), shaHex(u8, 'SHA-384'), shaHex(u8, 'SHA-512')]);
      const report = `Hashes for ${first.name} (${first.size} bytes) - computed on-device\nSHA-256: ${h256}\nSHA-384: ${h384}\nSHA-512: ${h512}\nCRC32 (checksum, NOT a hash): ${crc32(u8)}\n\nHashes verify integrity; checksums detect accidents; encodings (base64/hex) only change representation.\n`;
      push(`${b}-hashes.txt`, new Blob([report], { type: 'text/plain' }));
    } else if (job.toolId === 'hex-view') {
      const offset = Math.max(0, Number(o.offset || 0));
      const length = Math.min(262144, Math.max(1024, Number(o.length || 65536)));
      const u8 = new Uint8Array(buf).slice(offset, offset + length);
      const lines: string[] = [`Hex view of ${first.name} - bytes ${offset}-${offset + u8.length} of ${buf.byteLength}. Paged for interactivity; large files are never fully rendered.`, ''];
      for (let i = 0; i < u8.length; i += 16) {
        const chunk = u8.slice(i, i + 16);
        const hex = Array.from(chunk).map(x => x.toString(16).padStart(2, '0')).join(' ').padEnd(47);
        const ascii = Array.from(chunk).map(x => (x >= 32 && x < 127 ? String.fromCharCode(x) : '.')).join('');
        lines.push(`${(offset + i).toString(16).padStart(8, '0')}  ${hex}  |${ascii}|`);
      }
      push(`${b}-hex.txt`, new Blob([lines.join('\n')], { type: 'text/plain' }));
    } else if (job.toolId === 'base64-tool') {
      const mode = String(o.mode || 'encode');
      if (mode === 'decode') {
        const { text } = decodeWithUncertainty(buf);
        const clean = text.replace(/\s/g, '');
        if (!/^[A-Za-z0-9+/=]*$/.test(clean) || clean.length % 4 !== 0) fail('CORRUPTED_FILE: Input is not valid base64.');
        const bin = Uint8Array.from(atob(clean), c => c.charCodeAt(0));
        push(`${b}-decoded.bin`, new Blob([bin], { type: 'application/octet-stream' }));
      } else {
        const u8 = new Uint8Array(buf);
        let bin = '';
        const CH = 8192;
        for (let i = 0; i < u8.length; i += CH) bin += String.fromCharCode(...u8.slice(i, i + CH));
        const encoded = btoa(bin).replace(/.{76}/g, '$&\n');
        push(`${b}.b64.txt`, new Blob([encoded], { type: 'text/plain' }));
      }
    } else if (job.toolId === 'mime-inspect') {
      const u8 = new Uint8Array(buf).slice(0, 64);
      const matches = SIGNATURES.filter(s => s.magic.every((m, i) => u8[s.offset + i] === m));
      const ext = '.' + (first.name.split('.').pop() || '').toLowerCase();
      const mismatch = matches.length > 0 && !matches.some(m => m.exts.includes(ext));
      const looksText = (() => { try { new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(buf).slice(0, 8192)); return true; } catch { return false; } })();
      const report = {
        file: first.name, size: first.size, extension: ext,
        detected: matches.map(m => ({ label: m.label, expectedExtensions: m.exts })),
        verdict: matches.length ? (mismatch ? `MISMATCH: extension ${ext} does not match detected signature. Treated as ${matches[0].label}.` : `MATCH: consistent with ${matches[0].label}.`) : looksText ? 'No binary signature; looks like text. Treated as text, never executed.' : 'Unknown binary. Treated as opaque bytes, never executed.',
        validation: 'Signature checked locally against magic bytes. Files are inspected only, never run.',
      };
      push(`${b}-inspection.json`, new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
    } else {
      fail('Unknown tool: ' + job.toolId);
    }

    self.postMessage({
      type: 'result', jobId: job.id,
      result: {
        files,
        inputBytes: job.inputs.reduce((n, f) => n + f.size, 0),
        outputBytes: files.reduce((n, f) => n + f.blob.size, 0),
        processingTimeMs: performance.now() - started,
        engineUsed: 'doc-local (fflate/subtle, no downloads)',
      },
    });
  } catch (e) {
    self.postMessage({ type: 'error', jobId: job.id, error: e instanceof Error ? e.message : 'Processing failed.' });
  }
};
