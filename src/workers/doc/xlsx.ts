// Reads Excel workbooks (XLSX) as values, and builds a plain workbook from rows of text.
// Formulas are never calculated: the result Excel saved with the file is what gets read.
import { strFromU8, strToU8, zipSync } from 'fflate';
import { attr, childLocal, childrenLocal, escapeXml, findAll, local, parseXml, scanXml } from './xml';

export interface Sheet {
  name: string; state: string; kind: 'worksheet' | 'other';
  rows: string[][]; rowCount: number; columnCount: number;
  cells: number; formulas: number; dateCells: number; mergedRanges: number;
}
export interface Workbook { sheets: Sheet[]; date1904: boolean; definedNames: string[]; }

function columnIndex(letters: string): number {
  let n = 0;
  for (let i = 0; i < letters.length; i += 1) n = n * 26 + (letters.charCodeAt(i) - 64);
  return n - 1;
}
export function columnName(index: number): string {
  let s = ''; let n = index;
  do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0);
  return s;
}

type DateKind = '' | 'date' | 'time' | 'datetime';
const BUILTIN_DATES: Record<number, DateKind> = { 14: 'date', 15: 'date', 16: 'date', 17: 'date', 18: 'time', 19: 'time', 20: 'time', 21: 'time', 22: 'datetime', 45: 'time', 46: 'time', 47: 'time' };
for (const id of [27, 28, 29, 30, 31, 36, 50, 51, 52, 53, 54, 55, 56, 57, 58]) BUILTIN_DATES[id] = 'date';
for (const id of [32, 33, 34, 35]) BUILTIN_DATES[id] = 'time';
function dateKindOfFormat(code: string): DateKind {
  const elapsed = /\[(h+|m+|s+)\]/i.test(code);
  const bare = code.replace(/"[^"]*"/g, '').replace(/\\./g, '').replace(/\[[^\]]*\]/g, '').replace(/[_*]./g, '');
  if (/general/i.test(bare)) return '';
  const hasDate = /[yd]/i.test(bare);
  const hasTime = elapsed || /[hs]/i.test(bare);
  if (hasDate && hasTime) return 'datetime';
  if (hasDate) return 'date';
  if (hasTime) return 'time';
  return /m/i.test(bare) && !/[0#?]/.test(bare) ? 'date' : '';
}
function readStyles(xml: string | undefined): DateKind[] {
  if (!xml) return [];
  const root = parseXml(xml);
  const sheet = root.children.find(c => typeof c !== 'string' && local(c.name) === 'styleSheet');
  if (!sheet || typeof sheet === 'string') return [];
  const custom: Record<number, string> = {};
  for (const fmt of childrenLocal(childLocal(sheet, 'numFmts'), 'numFmt')) custom[Number(attr(fmt, 'numFmtId'))] = attr(fmt, 'formatCode') ?? '';
  return childrenLocal(childLocal(sheet, 'cellXfs'), 'xf').map(xf => {
    const id = Number(attr(xf, 'numFmtId') ?? 0);
    return id in custom ? dateKindOfFormat(custom[id]) : BUILTIN_DATES[id] ?? '';
  });
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0');
function formatSerial(serial: number, kind: DateKind, date1904: boolean): string {
  const totalSeconds = Math.round(serial * 86400);
  const days = Math.floor(totalSeconds / 86400);
  const seconds = totalSeconds - days * 86400;
  const clock = (hours: number) => `${pad(hours)}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;
  // A time on its own may be a duration longer than a day, so the hours are not wrapped at 24.
  if (kind === 'time') return clock(Math.floor(totalSeconds / 3600));
  const time = clock(Math.floor(seconds / 3600));
  let date: string;
  if (!date1904 && days === 60) date = '1900-02-29'; // Excel's well known imaginary leap day
  else {
    const ms = date1904 ? Date.UTC(1904, 0, 1) + days * 86400000 : Date.UTC(1899, 11, days < 60 ? 31 : 30) + days * 86400000;
    const d = new Date(ms);
    date = `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  return kind === 'date' && seconds === 0 ? date : `${date} ${time}`;
}
/** Shows a stored number the way Excel does: 15 significant digits, so 0.1+0.2 reads 0.3. */
function tidyNumber(raw: string): string {
  const n = Number(raw);
  if (raw.trim() === '' || !Number.isFinite(n)) return raw;
  return String(Number(n.toPrecision(15)));
}

function readSharedStrings(xml: string | undefined): string[] {
  const strings: string[] = [];
  if (!xml) return strings;
  let current = ''; let inText = false; let phonetic = 0;
  scanXml(xml, {
    open(name, _attrs, selfClosing) {
      const n = local(name);
      if (n === 'si') current = '';
      else if (n === 'rPh' && !selfClosing) phonetic += 1;
      else if (n === 't' && !selfClosing) inText = true;
    },
    close(name) {
      const n = local(name);
      if (n === 'si') strings.push(current);
      else if (n === 'rPh') phonetic = Math.max(0, phonetic - 1);
      else if (n === 't') inText = false;
    },
    text(text) { if (inText && !phonetic) current += text; },
  });
  return strings;
}

function readSheet(xml: string, shared: string[], styles: DateKind[], date1904: boolean): Omit<Sheet, 'name' | 'state' | 'kind'> {
  const grid: string[][] = [];
  let rowIndex = -1; let nextColumn = 0;
  let cellRow = 0; let cellColumn = 0; let type = ''; let style = 0;
  let inCell = false; let inValue = false; let inInline = false; let inInlineText = false; let phonetic = 0;
  let value = ''; let inline = ''; let hasFormula = false;
  let cells = 0; let formulas = 0; let dateCells = 0; let mergedRanges = 0; let maxColumn = -1;
  scanXml(xml, {
    open(name, attrs, selfClosing) {
      const n = local(name);
      if (n === 'row') { const r = Number(attrs.r); rowIndex = Number.isFinite(r) && r > 0 ? r - 1 : rowIndex + 1; nextColumn = 0; }
      else if (n === 'c') {
        const ref = /^([A-Z]+)(\d+)$/.exec(attrs.r ?? '');
        cellColumn = ref ? columnIndex(ref[1]) : nextColumn;
        cellRow = ref ? Number(ref[2]) - 1 : Math.max(0, rowIndex);
        nextColumn = cellColumn + 1;
        type = attrs.t ?? ''; style = Number(attrs.s ?? 0);
        inCell = true; value = ''; inline = ''; hasFormula = false;
      } else if (!inCell) { if (n === 'mergeCell') mergedRanges += 1; }
      else if (n === 'v' && !selfClosing) inValue = true;
      else if (n === 'f') hasFormula = true;
      else if (n === 'is' && !selfClosing) inInline = true;
      else if (n === 'rPh' && !selfClosing) phonetic += 1;
      else if (n === 't' && inInline && !selfClosing) inInlineText = true;
    },
    close(name) {
      const n = local(name);
      if (n === 'v') inValue = false;
      else if (n === 'is') inInline = false;
      else if (n === 'rPh') phonetic = Math.max(0, phonetic - 1);
      else if (n === 't') inInlineText = false;
      else if (n === 'c' && inCell) {
        inCell = false;
        let text: string;
        if (type === 's') text = shared[Number(value)] ?? '';
        else if (type === 'inlineStr') text = inline;
        else if (type === 'b') text = value === '1' ? 'TRUE' : value === '0' ? 'FALSE' : value;
        else if (type === 'str' || type === 'e') text = value;
        else if (type === 'd') { text = value.replace(/T00:00:00(\.0+)?Z?$/, '').replace('T', ' ').replace(/Z$/, ''); if (value) dateCells += 1; }
        else if (value !== '' && styles[style] && Number.isFinite(Number(value))) { text = formatSerial(Number(value), styles[style], date1904); dateCells += 1; }
        else text = tidyNumber(value);
        if (hasFormula) formulas += 1;
        if (text !== '' || hasFormula) {
          cells += 1;
          (grid[cellRow] ??= [])[cellColumn] = text;
          if (cellColumn > maxColumn) maxColumn = cellColumn;
        }
      }
    },
    text(text) { if (inValue) value += text; else if (inInlineText && !phonetic) inline += text; },
  });
  const rows: string[][] = [];
  for (let r = 0; r < grid.length; r += 1) {
    const source = grid[r] ?? [];
    const row = new Array<string>(maxColumn + 1);
    for (let c = 0; c <= maxColumn; c += 1) row[c] = source[c] ?? '';
    rows.push(row);
  }
  return { rows, rowCount: rows.length, columnCount: maxColumn + 1, cells, formulas, dateCells, mergedRanges };
}

export function readWorkbook(files: Record<string, Uint8Array>): Workbook {
  const part = (path: string) => (files[path] ? strFromU8(files[path]) : undefined);
  let workbookPath = 'xl/workbook.xml';
  const rootRels = part('_rels/.rels');
  if (rootRels) {
    const rel = findAll(parseXml(rootRels), 'Relationship').find(r => (r.attrs.Type ?? '').endsWith('/officeDocument'));
    const target = rel?.attrs.Target?.replace(/^\//, '');
    if (target && files[target]) workbookPath = target;
  }
  const workbookXml = part(workbookPath);
  if (!workbookXml) throw new Error('CORRUPTED_FILE: This file has no workbook inside. It may be another kind of file saved with an .xlsx name.');
  const folder = workbookPath.slice(0, workbookPath.lastIndexOf('/') + 1);
  const resolve = (target: string) => {
    if (target.startsWith('/')) return target.slice(1);
    const parts = folder.split('/').filter(Boolean);
    for (const piece of target.split('/')) { if (piece === '..') parts.pop(); else if (piece && piece !== '.') parts.push(piece); }
    return parts.join('/');
  };
  const rels: Record<string, { type: string; path: string }> = {};
  const relsXml = part(`${folder}_rels/${workbookPath.slice(folder.length)}.rels`);
  if (relsXml) for (const rel of findAll(parseXml(relsXml), 'Relationship')) rels[rel.attrs.Id ?? ''] = { type: (rel.attrs.Type ?? '').split('/').pop() ?? '', path: resolve(rel.attrs.Target ?? '') };
  const root = parseXml(workbookXml);
  const workbook = root.children.find(c => typeof c !== 'string' && local(c.name) === 'workbook');
  if (!workbook || typeof workbook === 'string') throw new Error('CORRUPTED_FILE: The workbook definition inside this file could not be read.');
  const sheetNodes = childrenLocal(childLocal(workbook, 'sheets'), 'sheet');
  if (!sheetNodes.length) throw new Error('CORRUPTED_FILE: This workbook has no sheets.');
  const date1904 = /^(1|true)$/i.test(attr(childLocal(workbook, 'workbookPr'), 'date1904') ?? '');
  const byType = (type: string, fallback: string) => Object.values(rels).find(r => r.type === type)?.path ?? fallback;
  const shared = readSharedStrings(part(byType('sharedStrings', `${folder}sharedStrings.xml`)));
  const styles = readStyles(part(byType('styles', `${folder}styles.xml`)));
  // Without relationships, fall back to sheet1.xml, sheet2.xml ... in numeric order.
  const fallbackPaths = Object.keys(files).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((x, y) => Number(/(\d+)\.xml$/.exec(x)![1]) - Number(/(\d+)\.xml$/.exec(y)![1]));
  const sheets: Sheet[] = sheetNodes.map((node, index) => {
    const rel = rels[attr(node, 'id') ?? ''];
    const path = rel?.path ?? fallbackPaths[index];
    const isWorksheet = rel ? rel.type === 'worksheet' : true;
    const xml = isWorksheet && path ? part(path) : undefined;
    const data = xml ? readSheet(xml, shared, styles, date1904) : { rows: [], rowCount: 0, columnCount: 0, cells: 0, formulas: 0, dateCells: 0, mergedRanges: 0 };
    return { name: attr(node, 'name') ?? `Sheet${index + 1}`, state: attr(node, 'state') ?? 'visible', kind: isWorksheet ? 'worksheet' : 'other', ...data };
  });
  const definedNames = childrenLocal(childLocal(workbook, 'definedNames'), 'definedName').map(n => attr(n, 'name') ?? '').filter(Boolean);
  return { sheets, date1904, definedNames };
}

/** A one-sheet workbook in which every cell is text, so nothing is reinterpreted or calculated. */
export function buildTextWorkbook(rows: string[][], sheetName: string): Uint8Array {
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const safeName = sheetName.replace(/[\\/?*[\]:]/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 31) || 'Sheet1';
  let maxColumn = 0;
  const parts: string[] = [];
  rows.forEach((row, r) => {
    let cells = '';
    row.forEach((raw, c) => {
      if (raw === '' || raw === undefined) return;
      if (c > maxColumn) maxColumn = c;
      const text = escapeXml(raw.replace(/\r\n?/g, '\n'));
      cells += `<c r="${columnName(c)}${r + 1}" s="1" t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`;
    });
    parts.push(`<row r="${r + 1}">${cells}</row>`);
  });
  const dimension = rows.length ? `A1:${columnName(maxColumn)}${rows.length}` : 'A1';
  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  return zipSync({
    '[Content_Types].xml': strToU8(`${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    '_rels/.rels': strToU8(`${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(`${head}<workbook ${ns}><sheets><sheet name="${escapeXml(safeName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    // One text format (numFmtId 49, "@") so a cell that is edited later stays text too.
    'xl/styles.xml': strToU8(`${head}<styleSheet ${ns}><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`),
    'xl/worksheets/sheet1.xml': strToU8(`${head}<worksheet ${ns}><dimension ref="${dimension}"/><sheetData>${parts.join('')}</sheetData></worksheet>`),
  });
}
