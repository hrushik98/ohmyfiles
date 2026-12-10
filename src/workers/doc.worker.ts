// Worker for the document, spreadsheet, archive, text and developer tools.
// Every tool reads the selected file on this device, writes its result into memory and hands it back.
import { unzipSync, zipSync } from 'fflate';
import type { OutputFile, WorkerRequest } from '../processing/types';
import { LIMITS, openArchive } from './doc/archive';
import { diffTexts } from './doc/diff';
import { docxToHtml, docxToMarkdown, docxToText, readDocx } from './doc/docx';
import { officeKind, readMetadata, stripMetadata } from './doc/ooxml-meta';
import { inspectSignature } from './doc/signatures';
import { DELIMITERS, decodeText, detectDelimiter, parseDelimited, sniffEncoding, writeDelimited } from './doc/text';
import { buildTextWorkbook, readWorkbook } from './doc/xlsx';

const MAX_INPUT_BYTES = 100 * 1024 * 1024;
const MAX_SEARCH_RESULTS = 1000;
const MAX_DIFF_LINES = 100000;

function fail(msg: string): never { throw new Error(msg); }
function base(name: string) { return name.replace(/\.[^.]+$/, '') || 'output'; }
function progress(jobId: string, n: number | null, stage: string) {
  self.postMessage({ type: 'progress', jobId, value: { progress: n, stage } });
}

function unzipOffice(bytes: Uint8Array, what: string): Record<string, Uint8Array> {
  try {
    return unzipSync(bytes);
  } catch {
    fail(`CORRUPTED_FILE: This ${what} file is damaged or incomplete and cannot be opened.`);
  }
}

const MIME_BY_EXTENSION: Record<string, string> = { txt: 'text/plain', md: 'text/markdown', log: 'text/plain', csv: 'text/csv', tsv: 'text/tab-separated-values', json: 'application/json', html: 'text/html', htm: 'text/html', xml: 'application/xml', pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac', mp4: 'video/mp4', webm: 'video/webm', zip: 'application/zip', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
const mimeOf = (name: string) => MIME_BY_EXTENSION[(name.split('.').pop() ?? '').toLowerCase()] ?? 'application/octet-stream';

function resolveDelimiter(option: unknown, text: string): string {
  const chosen = String(option ?? '');
  return DELIMITERS.includes(chosen) ? chosen : detectDelimiter(text);
}

/** Finds a column by its header name, or by its position counted from 1. */
function resolveColumn(spec: string, header: string[] | null, width: number): number {
  const wanted = spec.trim();
  if (header) {
    const exact = header.findIndex(h => h.trim() === wanted);
    if (exact >= 0) return exact;
    const loose = header.findIndex(h => h.trim().toLowerCase() === wanted.toLowerCase());
    if (loose >= 0) return loose;
  }
  if (/^\d+$/.test(wanted) && Number(wanted) >= 1 && Number(wanted) <= width) return Number(wanted) - 1;
  if (header) fail(`There is no column called "${wanted}". The columns are: ${header.map(h => h.trim() || '(blank)').join(', ')}.`);
  fail(`There is no column ${wanted}. Without a header row, use a column number from 1 to ${width}.`);
}

async function searchText(file: File, query: string, useRegex: boolean, caseSensitive: boolean, jobId: string) {
  let pattern: RegExp | null = null;
  if (useRegex) {
    const flags = caseSensitive ? '' : 'i';
    try { pattern = new RegExp(query, flags + 'u'); } catch { try { pattern = new RegExp(query, flags); } catch (error) { fail(`That regular expression is not valid: ${error instanceof Error ? error.message.replace(/^Invalid regular expression: (\/.*\/[a-z]*: )?/, '') : 'check the pattern'}.`); } }
  }
  const needle = caseSensitive ? query : query.toLowerCase();
  const sniffed = sniffEncoding(new Uint8Array(await file.slice(0, 4096).arrayBuffer()));
  const attempt = async (encoding: string, fatal: boolean) => {
    const decoder = new TextDecoder(encoding, { fatal });
    const reader = file.slice(sniffed.bomLength).stream().getReader();
    const hits: string[] = [];
    let matches = 0; let lines = 0; let carry = ''; let read = 0;
    const test = (line: string) => {
      lines += 1;
      const found = pattern ? pattern.test(line) : (caseSensitive ? line : line.toLowerCase()).includes(needle);
      if (!found) return;
      matches += 1;
      if (hits.length < MAX_SEARCH_RESULTS) hits.push(`L${lines}: ${line.length > 2000 ? line.slice(0, 2000) + ' ...' : line}`);
    };
    const feed = (text: string, last: boolean) => {
      const parts = (carry + text).split('\n');
      carry = last ? '' : parts.pop() ?? '';
      if (last && parts[parts.length - 1] === '') parts.pop();
      for (const part of parts) test(part.endsWith('\r') ? part.slice(0, -1) : part);
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      read += value.length;
      feed(decoder.decode(value, { stream: true }), false);
      progress(jobId, file.size ? Math.min(0.99, read / file.size) : null, 'Searching');
    }
    feed(decoder.decode(), true);
    return { hits, matches, lines };
  };
  let encoding = sniffed.encoding === 'utf-8' ? 'UTF-8' : sniffed.encoding === 'utf-16le' ? 'UTF-16 LE' : 'UTF-16 BE';
  let outcome: { hits: string[]; matches: number; lines: number };
  if (sniffed.encoding !== 'utf-8') outcome = await attempt(sniffed.encoding, false);
  else {
    try { outcome = await attempt('utf-8', true); } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      encoding = 'Windows-1252 (guessed, because the file is not valid UTF-8; some characters may be shown wrongly)';
      outcome = await attempt('windows-1252', false);
    }
  }
  const head = [
    `Search results for ${file.name}`,
    `Searched for: ${query} (${useRegex ? 'regular expression' : 'plain text'}, ${caseSensitive ? 'matching case' : 'ignoring case'})`,
    `Encoding: ${encoding}`,
    `Lines scanned: ${outcome.lines}`,
    `Matching lines: ${outcome.matches}${outcome.matches > outcome.hits.length ? ` (the first ${outcome.hits.length} are listed)` : ''}`,
    '---',
  ];
  return head.join('\n') + '\n' + outcome.hits.join('\n') + (outcome.hits.length ? '\n' : '');
}

const BASE64_SOURCE_NAME = /\.(b64|base64)(\.txt)?$/i;
function decodedName(inputName: string, bytes: Uint8Array): string {
  const stripped = inputName.replace(BASE64_SOURCE_NAME, '');
  // "photo.png.b64" was made from "photo.png": give the original name back.
  if (stripped !== inputName && /\.[A-Za-z0-9]{1,8}$/.test(stripped)) return stripped;
  const stem = stripped !== inputName ? stripped : base(inputName);
  const found = inspectSignature(bytes, 'x', bytes.length).detected[0];
  return `${stem}-decoded${found?.expectedExtensions[0] ?? '.bin'}`;
}

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  const { job } = data;
  const started = performance.now();
  const files: OutputFile[] = [];
  try {
    const first = job.inputs[0];
    const o = job.options;
    const b = base(first.name);
    const push = (name: string, blob: Blob) => files.push({ name, blob });
    if (job.inputs.some(f => f.size > MAX_INPUT_BYTES) && job.toolId !== 'text-search' && job.toolId !== 'hex-view') fail('This file is over 100 MB, which is more than this tool can handle in a browser.');
    const readFirst = async () => new Uint8Array(await first.arrayBuffer());

    if (job.toolId === 'docx-extract-text' || job.toolId === 'docx-to-text' || job.toolId === 'docx-to-markdown' || job.toolId === 'doc-preview-print') {
      progress(job.id, null, 'Reading the Word document');
      const model = readDocx(unzipOffice(await readFirst(), 'Word'));
      if (!model.blocks.length) fail('This document has no text to extract. It may contain only images.');
      if (job.toolId === 'docx-to-markdown') push(`${b}.md`, new Blob([docxToMarkdown(model)], { type: 'text/markdown' }));
      else if (job.toolId === 'doc-preview-print') push(`${b}-preview.html`, new Blob([docxToHtml(model, first.name)], { type: 'text/html' }));
      else push(`${b}.txt`, new Blob([docxToText(model)], { type: 'text/plain' }));
    } else if (job.toolId === 'doc-metadata') {
      progress(job.id, null, 'Reading document properties');
      const report = readMetadata(unzipOffice(await readFirst(), 'Office'), first.name, first.size);
      push(`${b}-metadata.json`, new Blob([JSON.stringify(report, null, 2) + '\n'], { type: 'application/json' }));
    } else if (job.toolId === 'doc-strip-metadata') {
      progress(job.id, null, 'Removing hidden details');
      const entries = unzipOffice(await readFirst(), 'Office');
      const kind = officeKind(entries);
      const cleaned = stripMetadata(entries);
      const ext = kind === 'Excel workbook' ? 'xlsx' : kind === 'PowerPoint presentation' ? 'pptx' : 'docx';
      push(`${b}-clean.${ext}`, new Blob([zipSync(cleaned.files) as BlobPart], { type: mimeOf(`x.${ext}`) }));
    } else if (job.toolId === 'sheet-inspect') {
      progress(job.id, null, 'Inspecting workbook');
      const entries = unzipOffice(await readFirst(), 'Excel');
      const names = Object.keys(entries);
      const workbook = readWorkbook(entries);
      const meta = readMetadata(entries, first.name, first.size);
      const hasMacros = names.some(n => /vbaProject\.bin$/i.test(n));
      const externalLinks = names.filter(n => /^xl\/externalLinks\/externalLink\d+\.xml$/i.test(n)).length;
      const report = {
        file: first.name, size: first.size,
        sheetCount: workbook.sheets.length,
        sheets: workbook.sheets.map((s, index) => ({
          position: index + 1, name: s.name, visibility: s.state, type: s.kind === 'worksheet' ? 'worksheet' : 'chart or other sheet',
          rows: s.rowCount, columns: s.columnCount, dims: `${s.rowCount} rows x ${s.columnCount} cols`,
          filledCells: s.cells, formulaCells: s.formulas, hasFormulas: s.formulas > 0, dateCells: s.dateCells, mergedRanges: s.mergedRanges,
          formulaNote: s.formulas ? `${s.formulas} cells hold formulas. Their last saved results are shown; nothing was recalculated.` : 'No formulas.',
        })),
        definedNames: workbook.definedNames,
        dateSystem: workbook.date1904 ? '1904' : '1900',
        hasMacros,
        macroNote: hasMacros ? 'This workbook contains macros. They were not run.' : 'No macros.',
        hasExternalLinks: externalLinks > 0,
        externalLinkCount: externalLinks,
        externalNote: externalLinks ? 'This workbook refers to other workbooks. Those links were not followed.' : 'No links to other workbooks.',
        properties: meta.properties,
      };
      push(`${b}-workbook.json`, new Blob([JSON.stringify(report, null, 2) + '\n'], { type: 'application/json' }));
    } else if (job.toolId === 'xlsx-to-csv') {
      progress(job.id, null, 'Converting to CSV');
      const { sheets } = readWorkbook(unzipOffice(await readFirst(), 'Excel'));
      const wanted = String(o.sheet ?? '').trim();
      const usable = sheets.filter(s => s.kind === 'worksheet');
      let chosen = usable;
      if (wanted) {
        const byName = sheets.find(s => s.name === wanted) ?? sheets.find(s => s.name.toLowerCase() === wanted.toLowerCase());
        const byNumber = /^\d+$/.test(wanted) && Number(wanted) >= 1 ? sheets[Number(wanted) - 1] : undefined;
        const sheet = byName ?? byNumber;
        if (!sheet) fail(`There is no sheet "${wanted}" in this workbook. The sheets are: ${sheets.map((s, i) => `${i + 1}. ${s.name}`).join(', ')}.`);
        if (sheet.kind !== 'worksheet') fail(`"${sheet.name}" is a chart sheet, so it has no cells to export.`);
        chosen = [sheet];
      }
      if (!chosen.length) fail('This workbook has no worksheets with cells to export.');
      const guardFormulas = o.safeExport !== false;
      for (const sheet of chosen) push(`${b}-${sheet.name.replace(/[\\/:*?"<>|]/g, '_')}.csv`, new Blob([writeDelimited(sheet.rows, ',', { guardFormulas, lineEnding: '\r\n' })], { type: 'text/csv' }));
    } else if (job.toolId === 'csv-to-xlsx') {
      progress(job.id, null, 'Building workbook');
      const { text } = decodeText(await readFirst());
      const rows = parseDelimited(text, resolveDelimiter(o.delimiter, text));
      if (!rows.length) fail('This file has no rows to put in a workbook.');
      if (rows.length > 1048576) fail('This file has more rows than a worksheet can hold (1,048,576).');
      if (rows.some(r => r.length > 16384)) fail('This file has more columns than a worksheet can hold (16,384). Check that the right delimiter is selected.');
      push(`${b}.xlsx`, new Blob([buildTextWorkbook(rows, b) as BlobPart], { type: mimeOf('x.xlsx') }));
    } else if (job.toolId === 'archive-inspect' || job.toolId === 'archive-extract') {
      progress(job.id, null, 'Reading archive');
      const archive = openArchive(await readFirst(), first.name);
      const fileEntries = archive.entries.filter(e => e.type === 'file');
      if (job.toolId === 'archive-inspect') {
        const risky = fileEntries.filter(e => /\.(exe|dll|bat|cmd|com|scr|msi|ps1|vbs|js|jse|wsf|jar|sh|app|apk|lnk)$/i.test(e.name)).map(e => e.name);
        const report = {
          file: first.name, kind: archive.kind,
          entryCount: fileEntries.length,
          folderCount: archive.entries.filter(e => e.type === 'folder').length,
          totalUncompressed: archive.totalSize,
          compressedSize: first.size,
          safeToExtract: archive.problems.length === 0,
          problems: archive.problems,
          entries: archive.entries.slice(0, LIMITS.maxEntries).map(e => ({ name: e.name, size: e.size, type: e.type, ...(e.compressedSize !== null && e.type === 'file' ? { compressedSize: e.compressedSize } : {}), ...(e.encrypted ? { passwordProtected: true } : {}), ...(e.unsafe ? { unsafePath: true } : {}) })),
          truncated: archive.entries.length > LIMITS.maxEntries,
          programsAndScripts: risky.slice(0, 50),
          executableNote: risky.length ? `${risky.length} program or script files are inside. They were listed, not run.` : 'No program or script files found by name.',
          limits: { maxEntries: LIMITS.maxEntries, maxBytes: LIMITS.maxBytes, maxRatio: LIMITS.maxRatio },
          note: 'Listed without unpacking any file to disk. 7z and RAR archives are not supported.',
        };
        push(`${b.replace(/\.tar$/i, '')}-contents.json`, new Blob([JSON.stringify(report, null, 2) + '\n'], { type: 'application/json' }));
      } else {
        if (archive.problems.length) {
          const ordered = [...archive.problems].sort((x, y) => Number(y.startsWith('UNSAFE_PATH')) - Number(x.startsWith('UNSAFE_PATH')));
          fail(`${ordered.join(' ')} Nothing was extracted.`);
        }
        if (!fileEntries.length) fail('This archive has no files in it.');
        const seen = new Set<string>();
        fileEntries.forEach((entry, index) => {
          progress(job.id, index / fileEntries.length, `Extracting ${index + 1} of ${fileEntries.length}`);
          let name = entry.name.replace(/\\/g, '/').split('/').filter(part => part && part !== '.').join('/') || 'file';
          if (seen.has(name)) { let n = 2; while (seen.has(`${name} (${n})`)) n += 1; name = `${name} (${n})`; }
          seen.add(name);
          push(name, new Blob([entry.read!() as BlobPart], { type: mimeOf(name) }));
        });
      }
    } else if (job.toolId === 'csv-filter') {
      progress(job.id, null, 'Filtering rows');
      const bytes = await readFirst();
      const { text, bom } = decodeText(bytes);
      const delimiter = resolveDelimiter(o.delimiter, text);
      const rows = parseDelimited(text, delimiter);
      if (!rows.length) fail('This file has no rows.');
      const hasHeader = o.hasHeader !== false;
      const header = hasHeader ? rows[0] : null;
      const body = hasHeader ? rows.slice(1) : rows;
      const width = rows.reduce((n, r) => Math.max(n, r.length), 0);
      const query = String(o.query ?? '');
      const needle = query.toLowerCase();
      const columnSpec = String(o.column ?? '').trim();
      const column = columnSpec && columnSpec.toLowerCase() !== 'all' ? resolveColumn(columnSpec, header, width) : -1;
      const mode = String(o.mode || 'contains');
      const test = (cell: string) => { const value = (cell ?? '').toLowerCase(); return mode === 'equals' ? value.trim() === needle.trim() : mode === 'starts' ? value.startsWith(needle) : mode === 'excludes' ? !value.includes(needle) : value.includes(needle); };
      const filtered = !query ? body : body.filter(r => { const cells = column >= 0 ? [r[column] ?? ''] : r; return mode === 'excludes' ? cells.every(test) : cells.some(test); });
      if (!filtered.length) fail(`No rows match "${query}"${column >= 0 ? ` in column ${header ? `"${header[column]}"` : column + 1}` : ''}. Nothing to export.`);
      const keepSpec = String(o.columns ?? '').trim();
      const keep = keepSpec ? keepSpec.split(',').filter(s => s.trim()).map(s => resolveColumn(s, header, width)) : null;
      const pick = (r: string[]) => (keep ? keep.map(i => r[i] ?? '') : r);
      const lineEnding = /\r\n/.test(text) ? '\r\n' : '\n';
      const out = (bom ? '﻿' : '') + writeDelimited([...(header ? [pick(header)] : []), ...filtered.map(pick)], delimiter, { guardFormulas: false, lineEnding });
      push(`${b}-filtered.${delimiter === '\t' ? 'tsv' : 'csv'}`, new Blob([out], { type: delimiter === '\t' ? 'text/tab-separated-values' : 'text/csv' }));
    } else if (job.toolId === 'text-search') {
      const query = String(o.query ?? '');
      if (!query) fail('Enter a search term.');
      progress(job.id, 0, 'Searching');
      push(`${b}-search.txt`, new Blob([await searchText(first, query, o.regex === true, o.caseSensitive === true, job.id)], { type: 'text/plain' }));
    } else if (job.toolId === 'text-diff') {
      progress(job.id, null, 'Comparing files');
      if (job.inputs.length !== 2) fail('Select exactly two files to compare.');
      const left = decodeText(await readFirst());
      const right = decodeText(new Uint8Array(await job.inputs[1].arrayBuffer()));
      const sameName = job.inputs[0].name === job.inputs[1].name;
      const result = diffTexts({ name: sameName ? `${job.inputs[0].name} (first)` : job.inputs[0].name, text: left.text }, { name: sameName ? `${job.inputs[1].name} (second)` : job.inputs[1].name, text: right.text }, MAX_DIFF_LINES);
      push(`${b}-diff.txt`, new Blob([result.report], { type: 'text/plain' }));
    } else if (job.toolId === 'hash-file') {
      progress(job.id, null, 'Hashing locally');
      const u8 = await readFirst();
      const hex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), x => x.toString(16).padStart(2, '0')).join('');
      const [h1, h256, h384, h512] = await Promise.all((['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'] as const).map(async alg => hex(await crypto.subtle.digest(alg, u8 as BufferSource))));
      let crc = 0xffffffff;
      for (let i = 0; i < u8.length; i += 1) { crc ^= u8[i]; for (let k = 0; k < 8; k += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1; }
      const crc32 = ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
      const report = `Hashes for ${first.name} (${first.size} bytes), computed on this device\nSHA-256: ${h256}\nSHA-384: ${h384}\nSHA-512: ${h512}\nSHA-1 (old, only for comparing with published SHA-1 values): ${h1}\nCRC32 (checksum, NOT a hash): ${crc32}\n\nA matching SHA value proves the file is the same, byte for byte. CRC32 only catches accidental damage. Base64 and hex are just ways to write bytes down, not checks.\n`;
      push(`${b}-hashes.txt`, new Blob([report], { type: 'text/plain' }));
    } else if (job.toolId === 'hex-view') {
      const offset = Math.max(0, Math.floor(Number(o.offset || 0)));
      const length = Math.min(262144, Math.max(16, Math.floor(Number(o.length || 65536))));
      if (offset >= first.size) fail(`The offset ${offset} is past the end of this file, which has ${first.size} bytes. The last byte is at offset ${first.size - 1}.`);
      const u8 = new Uint8Array(await first.slice(offset, offset + length).arrayBuffer());
      const end = offset + u8.length;
      const lines: string[] = [`Hex view of ${first.name}: bytes ${offset} to ${end - 1} of ${first.size} (offsets in hexadecimal).${end < first.size ? ` For the next page, set the offset to ${end}.` : ' This is the end of the file.'}`, ''];
      for (let i = 0; i < u8.length; i += 16) {
        const chunk = u8.subarray(i, i + 16);
        const cells = Array.from(chunk, x => x.toString(16).padStart(2, '0'));
        const hexPart = (cells.slice(0, 8).join(' ') + '  ' + cells.slice(8).join(' ')).padEnd(48);
        const ascii = Array.from(chunk, x => (x >= 32 && x < 127 ? String.fromCharCode(x) : '.')).join('');
        lines.push(`${(offset + i).toString(16).padStart(8, '0')}  ${hexPart}  |${ascii}|`);
      }
      push(`${b}-hex.txt`, new Blob([lines.join('\n') + '\n'], { type: 'text/plain' }));
    } else if (job.toolId === 'base64-tool') {
      const u8 = await readFirst();
      if (String(o.mode || 'encode') === 'decode') {
        const { text } = decodeText(u8);
        // Accept what people really have: wrapped lines, a data: URL prefix, the URL-safe alphabet, missing padding.
        let clean = text.replace(/^\s*data:[^,]*;base64,/i, '').replace(/\s+/g, '');
        if (!clean) fail('CORRUPTED_FILE: This file is empty, so there is no base64 to decode.');
        clean = clean.replace(/-/g, '+').replace(/_/g, '/');
        const bad = /[^A-Za-z0-9+/=]/.exec(clean);
        if (bad) fail(`CORRUPTED_FILE: This is not valid base64. It contains the character "${bad[0]}", which base64 never uses. To turn a file into base64, choose Encode.`);
        const unpadded = clean.replace(/=+$/, '');
        if (unpadded.includes('=') || clean.length - unpadded.length > 2 || unpadded.length % 4 === 1) fail('CORRUPTED_FILE: This is not valid base64. Its length or its "=" padding is wrong, so part of it may be missing.');
        const binary = atob(unpadded + '='.repeat((4 - (unpadded.length % 4)) % 4));
        const bin = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) bin[i] = binary.charCodeAt(i);
        const name = decodedName(first.name, bin);
        push(name, new Blob([bin], { type: mimeOf(name) }));
      } else {
        let bin = '';
        const CH = 8190; // a multiple of 3, so pieces can be encoded on their own and joined
        const pieces: string[] = [];
        for (let i = 0; i < u8.length; i += CH) { bin = String.fromCharCode(...u8.subarray(i, i + CH)); pieces.push(btoa(bin)); }
        const encoded = pieces.join('').replace(/.{76}/g, '$&\n');
        push(`${first.name}.b64.txt`, new Blob([encoded.endsWith('\n') ? encoded : encoded + '\n'], { type: 'text/plain' }));
      }
    } else if (job.toolId === 'mime-inspect') {
      const report = inspectSignature(await readFirst(), first.name, first.size);
      push(`${b}-inspection.json`, new Blob([JSON.stringify(report, null, 2) + '\n'], { type: 'application/json' }));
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
        engineUsed: 'On this device, no downloads',
      },
    });
  } catch (e) {
    self.postMessage({ type: 'error', jobId: job.id, error: e instanceof Error ? e.message : 'Processing failed.' });
  }
};
