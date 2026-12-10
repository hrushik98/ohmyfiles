// Text decoding and delimited-text (CSV, TSV) reading and writing.

export interface Decoded { text: string; encoding: string; uncertain: boolean; bom: boolean; }

/** Picks the encoding from the first bytes: a byte order mark, or the zero-byte pattern of UTF-16. */
export function sniffEncoding(head: Uint8Array): { encoding: 'utf-8' | 'utf-16le' | 'utf-16be'; bomLength: number } {
  if (head.length >= 3 && head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf) return { encoding: 'utf-8', bomLength: 3 };
  if (head.length >= 2 && head[0] === 0xff && head[1] === 0xfe) return { encoding: 'utf-16le', bomLength: 2 };
  if (head.length >= 2 && head[0] === 0xfe && head[1] === 0xff) return { encoding: 'utf-16be', bomLength: 2 };
  const span = Math.min(head.length & ~1, 2000);
  if (span >= 8) {
    let evenZero = 0; let oddZero = 0;
    for (let i = 0; i < span; i += 2) { if (head[i] === 0) evenZero += 1; if (head[i + 1] === 0) oddZero += 1; }
    const pairs = span / 2;
    if (oddZero > pairs * 0.4 && evenZero < pairs * 0.05) return { encoding: 'utf-16le', bomLength: 0 };
    if (evenZero > pairs * 0.4 && oddZero < pairs * 0.05) return { encoding: 'utf-16be', bomLength: 0 };
  }
  return { encoding: 'utf-8', bomLength: 0 };
}

export function decodeText(bytes: Uint8Array): Decoded {
  const { encoding, bomLength } = sniffEncoding(bytes.subarray(0, 4096));
  const body = bytes.subarray(bomLength);
  if (encoding !== 'utf-8') return { text: new TextDecoder(encoding).decode(body), encoding: encoding === 'utf-16le' ? 'UTF-16 LE' : 'UTF-16 BE', uncertain: bomLength === 0, bom: bomLength > 0 };
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(body), encoding: 'UTF-8', uncertain: false, bom: bomLength > 0 };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(body), encoding: 'Windows-1252 (guessed, the file is not valid UTF-8)', uncertain: true, bom: false };
  }
}

export const DELIMITERS = [',', '\t', ';', '|'];

/** Counts each candidate outside quotes on the first lines and picks the one used consistently. */
export function detectDelimiter(text: string): string {
  const counts: number[][] = DELIMITERS.map(() => []);
  let line = 0;
  let inQuotes = false;
  const current = DELIMITERS.map(() => 0);
  const flush = () => { current.forEach((n, i) => { counts[i].push(n); current[i] = 0; }); line += 1; };
  const limit = Math.min(text.length, 200000);
  let sawContent = false;
  for (let i = 0; i < limit && line < 12; i += 1) {
    const ch = text[i];
    if (ch === '"') { inQuotes = !inQuotes; sawContent = true; continue; }
    if (inQuotes) continue;
    if (ch === '\n') { if (sawContent) flush(); sawContent = false; continue; }
    if (ch === '\r') continue;
    sawContent = true;
    const at = DELIMITERS.indexOf(ch);
    if (at >= 0) current[at] += 1;
  }
  if (sawContent) flush();
  let best = ','; let bestScore = 0;
  DELIMITERS.forEach((delimiter, i) => {
    const list = counts[i];
    if (!list.length || list[0] === 0) return;
    const consistent = list.every(n => n === list[0]);
    const score = list[0] * (consistent ? 1000 : 1);
    if (score > bestScore) { best = delimiter; bestScore = score; }
  });
  return best;
}

/** RFC 4180 reader: quoted fields, doubled quotes, line breaks inside quotes, CRLF, LF or CR records. */
export function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let i = 0;
  const length = text.length;
  let fieldStart = true;
  const endField = () => { row.push(field); field = ''; fieldStart = true; };
  const endRow = () => { endField(); rows.push(row); row = []; };
  while (i < length) {
    const ch = text[i];
    if (fieldStart && ch === '"') {
      i += 1;
      for (;;) {
        const close = text.indexOf('"', i);
        if (close < 0) { field += text.slice(i); i = length; break; }
        field += text.slice(i, close);
        if (text[close + 1] === '"') { field += '"'; i = close + 2; continue; }
        i = close + 1;
        break;
      }
      fieldStart = false;
      continue;
    }
    if (ch === delimiter) { endField(); i += 1; continue; }
    if (ch === '\n') { endRow(); i += 1; continue; }
    if (ch === '\r') { endRow(); i += text[i + 1] === '\n' ? 2 : 1; continue; }
    field += ch;
    fieldStart = false;
    i += 1;
  }
  if (field !== '' || row.length || !fieldStart) endRow();
  return rows;
}

const PLAIN_NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
/**
 * A cell that a spreadsheet would run as a formula when the CSV is opened: it starts with =, +, -, @,
 * a tab or a carriage return. Plain numbers such as -42.5 are not formulas and are left alone.
 */
export const isFormulaLike = (value: string) => /^[=+\-@\t\r]/.test(value) && !PLAIN_NUMBER.test(value.trim());

export function writeDelimited(rows: string[][], delimiter: string, options: { guardFormulas: boolean; lineEnding: string }): string {
  const needsQuotes = new RegExp(`["\\n\\r${delimiter === '\t' ? '\\t' : delimiter === '|' ? '\\|' : delimiter}]`);
  const cell = (value: string) => {
    const v = options.guardFormulas && isFormulaLike(value) ? `'${value}` : value;
    return needsQuotes.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  return rows.map(r => r.map(c => cell(c ?? '')).join(delimiter)).join(options.lineEnding) + (rows.length ? options.lineEnding : '');
}
