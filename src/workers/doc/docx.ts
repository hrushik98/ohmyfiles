// Reads the text structure of a Word document (DOCX) and writes it back out as plain text,
// Markdown or printable HTML. Nothing in the document is executed and nothing is fetched.
import { strFromU8 } from 'fflate';
import { type XmlElement, attr, child, elements, findAll, parseXml, textContent } from './xml';

export interface Span { text: string; bold: boolean; italic: boolean; href: string; }
export interface Paragraph { kind: 'p'; spans: Span[]; heading: number; list: { ordered: boolean; level: number; number: number } | null; }
export interface Table { kind: 'table'; rows: Block[][][]; }
export type Block = Paragraph | Table;
export interface DocxModel { blocks: Block[]; notes: { label: string; blocks: Block[] }[]; }

interface StyleInfo { heading: number; numId: string; level: number; }
interface Context {
  links: Record<string, string>;
  styles: Record<string, StyleInfo>;
  ordered: Record<string, boolean[]>;
  counters: Map<string, number[]>;
  fields: { instruction: string; href: string; inResult: boolean }[];
  noteSources: { footnote: Record<string, XmlElement>; endnote: Record<string, XmlElement> };
  notes: { label: string; blocks: Block[] }[];
}

const on = (node: XmlElement | undefined) => !!node && !/^(0|false|off)$/i.test(attr(node, 'val') ?? '1');
const readPart = (files: Record<string, Uint8Array>, path: string) => (files[path] ? parseXml(strFromU8(files[path])) : undefined);

function resolveTarget(ownerPath: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = ownerPath.split('/').slice(0, -1);
  for (const piece of target.split('/')) {
    if (piece === '..') parts.pop();
    else if (piece && piece !== '.') parts.push(piece);
  }
  return parts.join('/');
}
const relsPathFor = (partPath: string) => { const at = partPath.lastIndexOf('/'); return `${partPath.slice(0, at + 1)}_rels/${partPath.slice(at + 1)}.rels`; };

function readRelationships(files: Record<string, Uint8Array>, partPath: string) {
  const root = readPart(files, relsPathFor(partPath));
  const list: { id: string; type: string; target: string; external: boolean }[] = [];
  if (root) for (const rel of findAll(root, 'Relationship')) list.push({ id: rel.attrs.Id ?? '', type: (rel.attrs.Type ?? '').split('/').pop() ?? '', target: rel.attrs.Target ?? '', external: rel.attrs.TargetMode === 'External' });
  return list;
}

function readStyles(root: XmlElement | undefined): Record<string, StyleInfo> {
  const raw: Record<string, { heading: number; numId: string; level: number; basedOn: string }> = {};
  if (root) for (const style of findAll(root, 'w:style')) {
    const id = attr(style, 'styleId') ?? '';
    const name = (attr(child(style, 'w:name'), 'val') ?? '').toLowerCase();
    const pPr = child(style, 'w:pPr');
    const numPr = child(pPr, 'w:numPr');
    let heading = 0;
    const byName = /^heading (\d)$/.exec(name);
    if (byName) heading = Number(byName[1]);
    else if (name === 'title') heading = 1;
    else { const outline = attr(child(pPr, 'w:outlineLvl'), 'val'); if (outline !== undefined && Number(outline) < 9) heading = Number(outline) + 1; }
    raw[id] = { heading, numId: attr(child(numPr, 'w:numId'), 'val') ?? '', level: Number(attr(child(numPr, 'w:ilvl'), 'val') ?? 0), basedOn: attr(child(style, 'w:basedOn'), 'val') ?? '' };
  }
  const resolved: Record<string, StyleInfo> = {};
  for (const id of Object.keys(raw)) {
    let heading = 0; let numId = ''; let level = 0;
    for (let at = id, depth = 0; at && raw[at] && depth < 12; at = raw[at].basedOn, depth += 1) {
      if (!heading) heading = raw[at].heading;
      if (!numId && raw[at].numId) { numId = raw[at].numId; level = raw[at].level; }
    }
    resolved[id] = { heading, numId, level };
  }
  return resolved;
}

function readNumbering(root: XmlElement | undefined): Record<string, boolean[]> {
  const ordered: Record<string, boolean[]> = {};
  if (!root) return ordered;
  const abstract: Record<string, boolean[]> = {};
  const levels = (node: XmlElement, into: boolean[]) => {
    for (const lvl of findAll(node, 'w:lvl')) {
      const format = attr(child(lvl, 'w:numFmt'), 'val') ?? 'decimal';
      into[Number(attr(lvl, 'ilvl') ?? 0)] = format !== 'bullet' && format !== 'none';
    }
    return into;
  };
  for (const node of findAll(root, 'w:abstractNum')) abstract[attr(node, 'abstractNumId') ?? ''] = levels(node, []);
  for (const num of findAll(root, 'w:num')) {
    const base = abstract[attr(child(num, 'w:abstractNumId'), 'val') ?? ''] ?? [];
    ordered[attr(num, 'numId') ?? ''] = levels(num, [...base]);
  }
  return ordered;
}

/** The URL of a HYPERLINK field, taken from its instruction text. */
function fieldHref(instruction: string): string {
  const match = /^\s*HYPERLINK\s+(?:\\l\s+"([^"]*)"|"([^"]*)")/i.exec(instruction);
  if (!match) return '';
  return match[1] !== undefined ? `#${match[1]}` : match[2];
}

function parseParagraph(p: XmlElement, ctx: Context, extra: Block[]): Paragraph {
  const spans: Span[] = [];
  const push = (text: string, bold: boolean, italic: boolean, href: string) => {
    if (!text) return;
    const field = ctx.fields[ctx.fields.length - 1];
    if (field && !field.inResult) return;
    const link = href || [...ctx.fields].reverse().find(f => f.href)?.href || '';
    const last = spans[spans.length - 1];
    if (last && last.bold === bold && last.italic === italic && last.href === link) last.text += text;
    else spans.push({ text, bold, italic, href: link });
  };
  const textBoxes = (node: XmlElement) => {
    if (node.name === 'w:txbxContent') { extra.push(...parseBlocks(node, ctx)); return; }
    if (node.name === 'mc:AlternateContent') {
      // The same text box is stored twice, for new and for old readers. Read one copy only.
      const branch = child(node, 'mc:Choice') ?? child(node, 'mc:Fallback');
      if (branch) textBoxes(branch);
      return;
    }
    for (const c of elements(node)) textBoxes(c);
  };
  const runContent = (r: XmlElement, href: string) => {
    const rPr = child(r, 'w:rPr');
    const bold = on(child(rPr, 'w:b'));
    const italic = on(child(rPr, 'w:i'));
    for (const c of elements(r)) {
      switch (c.name) {
        case 'w:t': push(textContent(c), bold, italic, href); break;
        case 'w:tab': push('\t', bold, italic, href); break;
        case 'w:br': case 'w:cr': push('\n', bold, italic, href); break;
        case 'w:noBreakHyphen': push('‑', bold, italic, href); break;
        case 'w:fldChar': {
          const type = attr(c, 'fldCharType');
          if (type === 'begin') ctx.fields.push({ instruction: '', href: '', inResult: false });
          else if (type === 'separate') { const field = ctx.fields[ctx.fields.length - 1]; if (field) { field.inResult = true; field.href = fieldHref(field.instruction); } }
          else if (type === 'end') ctx.fields.pop();
          break;
        }
        case 'w:instrText': { const field = ctx.fields[ctx.fields.length - 1]; if (field && !field.inResult) field.instruction += textContent(c); break; }
        case 'w:footnoteReference': case 'w:endnoteReference': {
          const kind = c.name === 'w:footnoteReference' ? 'footnote' : 'endnote';
          const source = ctx.noteSources[kind][attr(c, 'id') ?? ''];
          if (source) {
            const label = String(ctx.notes.length + 1);
            const note = { label, blocks: [] as Block[] };
            ctx.notes.push(note);
            note.blocks = parseBlocks(source, ctx);
            push(`[${label}]`, false, false, '');
          }
          break;
        }
        case 'w:drawing': case 'w:pict': case 'w:object': case 'mc:AlternateContent': textBoxes(c); break;
        default: break;
      }
    }
  };
  const walk = (node: XmlElement, href: string) => {
    for (const c of elements(node)) {
      switch (c.name) {
        case 'w:r': runContent(c, href); break;
        case 'w:hyperlink': {
          const id = attr(c, 'id');
          const anchor = attr(c, 'anchor');
          walk(c, (id && ctx.links[id]) || (anchor ? `#${anchor}` : href));
          break;
        }
        case 'w:fldSimple': walk(c, fieldHref(attr(c, 'instr') ?? '') || href); break;
        // Deleted and moved-away text is no longer part of the document.
        case 'w:del': case 'w:moveFrom': case 'w:pPr': break;
        case 'w:sdt': { const content = child(c, 'w:sdtContent'); if (content) walk(content, href); break; }
        case 'mc:AlternateContent': { const branch = child(c, 'mc:Choice') ?? child(c, 'mc:Fallback'); if (branch) walk(branch, href); break; }
        case 'w:ins': case 'w:moveTo': case 'w:smartTag': case 'w:customXml': case 'w:dir': case 'w:bdo': walk(c, href); break;
        default: break;
      }
    }
  };
  walk(p, '');

  const pPr = child(p, 'w:pPr');
  const style = ctx.styles[attr(child(pPr, 'w:pStyle'), 'val') ?? ''];
  const styleId = attr(child(pPr, 'w:pStyle'), 'val') ?? '';
  let heading = style?.heading ?? 0;
  if (!heading) { const byId = /^heading\s?([1-9])$/i.exec(styleId); if (byId) heading = Number(byId[1]); else if (/^title$/i.test(styleId)) heading = 1; }
  if (!heading) { const outline = attr(child(pPr, 'w:outlineLvl'), 'val'); if (outline !== undefined && Number(outline) < 9) heading = Number(outline) + 1; }
  const numPr = child(pPr, 'w:numPr');
  let numId = attr(child(numPr, 'w:numId'), 'val') ?? '';
  let level = Number(attr(child(numPr, 'w:ilvl'), 'val') ?? 0);
  if (!numPr && style?.numId) { numId = style.numId; level = style.level; }
  let list: Paragraph['list'] = null;
  if (!heading && numId && numId !== '0' && spans.some(s => s.text.trim())) {
    const counters = ctx.counters.get(numId) ?? [];
    counters[level] = (counters[level] ?? 0) + 1;
    counters.length = level + 1;
    ctx.counters.set(numId, counters);
    list = { ordered: ctx.ordered[numId]?.[level] ?? false, level: Math.max(0, Math.min(8, level)), number: counters[level] };
  }
  return { kind: 'p', spans, heading: Math.min(6, heading), list };
}

function parseTable(tbl: XmlElement, ctx: Context): Table {
  const rows: Block[][][] = [];
  const rowElements = (node: XmlElement): XmlElement[] => elements(node).flatMap(c => (c.name === 'w:tr' ? [c] : c.name === 'w:sdt' ? rowElements(child(c, 'w:sdtContent') ?? c) : c.name === 'w:ins' || c.name === 'w:customXml' ? rowElements(c) : []));
  for (const tr of rowElements(tbl)) {
    const cells: Block[][] = [];
    const cellElements = (node: XmlElement): XmlElement[] => elements(node).flatMap(c => (c.name === 'w:tc' ? [c] : c.name === 'w:sdt' ? cellElements(child(c, 'w:sdtContent') ?? c) : []));
    for (const tc of cellElements(tr)) {
      cells.push(parseBlocks(tc, ctx));
      const span = Number(attr(child(child(tc, 'w:tcPr'), 'w:gridSpan'), 'val') ?? 1);
      for (let extra = 1; extra < span && extra < 64; extra += 1) cells.push([]);
    }
    if (cells.length) rows.push(cells);
  }
  return { kind: 'table', rows };
}

function parseBlocks(container: XmlElement, ctx: Context): Block[] {
  const blocks: Block[] = [];
  for (const node of elements(container)) {
    if (node.name === 'w:p') {
      const extra: Block[] = [];
      const paragraph = parseParagraph(node, ctx, extra);
      if (paragraph.spans.some(s => s.text.trim())) blocks.push(paragraph);
      blocks.push(...extra);
    } else if (node.name === 'w:tbl') {
      const table = parseTable(node, ctx);
      if (table.rows.length) blocks.push(table);
    } else if (node.name === 'w:sdt') {
      const content = child(node, 'w:sdtContent');
      if (content) blocks.push(...parseBlocks(content, ctx));
    } else if (node.name === 'mc:AlternateContent') {
      const branch = child(node, 'mc:Choice') ?? child(node, 'mc:Fallback');
      if (branch) blocks.push(...parseBlocks(branch, ctx));
    } else if (node.name === 'w:ins' || node.name === 'w:moveTo' || node.name === 'w:customXml') {
      blocks.push(...parseBlocks(node, ctx));
    }
  }
  return blocks;
}

export function readDocx(files: Record<string, Uint8Array>): DocxModel {
  const rootRel = readRelationships(files, '').find(r => r.type === 'officeDocument');
  const mainPath = rootRel && files[resolveTarget('', rootRel.target)] ? resolveTarget('', rootRel.target) : 'word/document.xml';
  const main = readPart(files, mainPath);
  const body = main && findAll(main, 'w:body')[0];
  if (!body) throw new Error('CORRUPTED_FILE: This file has no Word content. It may be another kind of file saved with a .docx name.');
  const rels = readRelationships(files, mainPath);
  const partOf = (type: string, fallback: string) => { const rel = rels.find(r => r.type === type && !r.external); return rel ? resolveTarget(mainPath, rel.target) : fallback; };
  const noteMap = (path: string, name: string) => {
    const map: Record<string, XmlElement> = {};
    const root = readPart(files, path);
    if (root) for (const note of findAll(root, name)) { const type = attr(note, 'type'); if (!type || type === 'normal') map[attr(note, 'id') ?? ''] = note; }
    return map;
  };
  const ctx: Context = {
    links: Object.fromEntries(rels.filter(r => r.type === 'hyperlink' && r.external).map(r => [r.id, r.target])),
    styles: readStyles(readPart(files, partOf('styles', 'word/styles.xml'))),
    ordered: readNumbering(readPart(files, partOf('numbering', 'word/numbering.xml'))),
    counters: new Map(),
    fields: [],
    noteSources: { footnote: noteMap(partOf('footnotes', 'word/footnotes.xml'), 'w:footnote'), endnote: noteMap(partOf('endnotes', 'word/endnotes.xml'), 'w:endnote') },
    notes: [],
  };
  const blocks = parseBlocks(body, ctx);
  return { blocks, notes: ctx.notes };
}

// ----- shared helpers for the writers -----
const isWebLink = (href: string) => /^(https?:|mailto:)/i.test(href);
const spanText = (spans: Span[]) => spans.map(s => s.text).join('');
function blockPlain(block: Block): string {
  if (block.kind === 'p') return spanText(block.spans).replace(/\s*\n\s*/g, ' ').trim();
  return block.rows.map(row => row.map(cellPlain).join(' ')).join(' ');
}
const cellPlain = (cell: Block[]) => cell.map(blockPlain).filter(Boolean).join(' ');

// ----- plain text -----
function paragraphText(p: Paragraph): string {
  let text = '';
  for (const span of p.spans) text += span.text + (isWebLink(span.href) && span.text.trim() && span.text.trim() !== span.href ? ` (${span.href})` : '');
  text = text.replace(/[ \t]+$/gm, '');
  if (p.list) return '  '.repeat(p.list.level) + (p.list.ordered ? `${p.list.number}. ` : '- ') + text;
  return text;
}
function blocksToText(blocks: Block[]): string[] {
  const lines: string[] = [];
  blocks.forEach((block, index) => {
    if (block.kind === 'p') { lines.push(paragraphText(block)); return; }
    if (lines.length && lines[lines.length - 1] !== '') lines.push('');
    for (const row of block.rows) lines.push(row.map(cellPlain).join('\t'));
    if (index < blocks.length - 1) lines.push('');
  });
  return lines;
}
export function docxToText(model: DocxModel): string {
  const lines = blocksToText(model.blocks);
  if (model.notes.length) {
    lines.push('');
    for (const note of model.notes) lines.push(`[${note.label}] ${note.blocks.map(blockPlain).filter(Boolean).join(' ')}`);
  }
  return lines.join('\n') + '\n';
}

// ----- Markdown -----
const mdEscape = (text: string) => text.replace(/([\\`*_[\]<])/g, '\\$1');
const mdUrl = (href: string) => href.replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29');
function mdInline(spans: Span[], plain: boolean, lineBreak: string): string {
  let out = '';
  for (const span of spans) {
    const lead = /^\s*/.exec(span.text)![0];
    const core = span.text.slice(lead.length).replace(/\s+$/, '');
    const trail = span.text.slice(lead.length + core.length);
    if (!core) { out += span.text; continue; }
    let text = mdEscape(core);
    if (!plain) {
      if (span.bold && span.italic) text = `***${text}***`;
      else if (span.bold) text = `**${text}**`;
      else if (span.italic) text = `*${text}*`;
    }
    if (isWebLink(span.href)) text = `[${text}](${mdUrl(span.href)})`;
    out += lead + text + trail;
  }
  return out.replace(/[ \t]*\n[ \t]*/g, lineBreak).trim();
}
function mdTable(table: Table): string[] {
  const width = Math.max(...table.rows.map(r => r.length));
  const cellText = (cell: Block[] | undefined, header: boolean) => (cell ?? []).map(b => (b.kind === 'p' ? mdInline(b.spans, header, '<br>') : mdEscape(blockPlain(b)))).filter(Boolean).join('<br>').replace(/\|/g, '\\|');
  const lines: string[] = [];
  table.rows.forEach((row, index) => {
    lines.push('| ' + Array.from({ length: width }, (_, i) => cellText(row[i], index === 0)).join(' | ') + ' |');
    if (index === 0) lines.push('| ' + Array.from({ length: width }, () => '---').join(' | ') + ' |');
  });
  return lines;
}
function blocksToMarkdown(blocks: Block[]): string[] {
  const out: string[] = [];
  let previous: Paragraph['list'] = null;
  for (const block of blocks) {
    const list = block.kind === 'p' ? block.list : null;
    // Items of one list stay together. A bulleted list followed by a numbered one is two lists.
    const sameList = !!list && !!previous && !(list.level === 0 && previous.ordered !== list.ordered && previous.level === 0);
    if (out.length && !sameList) out.push('');
    if (block.kind === 'table') out.push(...mdTable(block));
    else if (block.heading) out.push('#'.repeat(block.heading) + ' ' + mdInline(block.spans, true, ' '));
    else if (block.list) out.push('    '.repeat(block.list.level) + (block.list.ordered ? `${block.list.number}. ` : '- ') + mdInline(block.spans, false, '  \n' + '    '.repeat(block.list.level + 1)));
    else out.push(mdInline(block.spans, false, '  \n').replace(/^(#{1,6}\s|[-+>]\s|\d+[.)]\s)/, '\\$1'));
    previous = list;
  }
  return out;
}
export function docxToMarkdown(model: DocxModel): string {
  const out = blocksToMarkdown(model.blocks);
  if (model.notes.length) {
    out.push('', '---', '');
    for (const note of model.notes) out.push(`\\[${note.label}\\] ${blocksToMarkdown(note.blocks).filter(Boolean).join(' ')}`, '');
  }
  return out.join('\n').replace(/\n+$/, '') + '\n';
}

// ----- printable HTML -----
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function htmlInline(spans: Span[]): string {
  let out = '';
  for (const span of spans) {
    let text = esc(span.text).replace(/\n/g, '<br>');
    if (span.bold) text = `<strong>${text}</strong>`;
    if (span.italic) text = `<em>${text}</em>`;
    if (isWebLink(span.href)) text = `<a href="${esc(span.href)}" rel="noopener noreferrer">${text}</a>`;
    out += text;
  }
  return out;
}
function htmlList(items: Paragraph[], start: number, level: number): [string, number] {
  const ordered = items[start].list!.ordered;
  let html = ordered ? '<ol>' : '<ul>';
  let i = start;
  while (i < items.length) {
    const item = items[i].list!;
    if (item.level < level || (item.level === level && item.ordered !== ordered)) break;
    html += ordered ? `<li value="${item.number}">` : '<li>';
    html += htmlInline(items[i].spans);
    i += 1;
    while (i < items.length && items[i].list!.level > level) {
      const [inner, next] = htmlList(items, i, items[i].list!.level);
      html += inner;
      i = next;
    }
    html += '</li>';
  }
  return [html + (ordered ? '</ol>' : '</ul>'), i];
}
function blocksToHtml(blocks: Block[]): string {
  const out: string[] = [];
  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i];
    if (block.kind === 'table') {
      out.push('<table>' + block.rows.map(row => '<tr>' + row.map(cell => `<td>${blocksToHtml(cell)}</td>`).join('') + '</tr>').join('') + '</table>');
    } else if (block.heading) {
      out.push(`<h${block.heading}>${htmlInline(block.spans)}</h${block.heading}>`);
    } else if (block.list) {
      const items: Paragraph[] = [];
      while (i < blocks.length && blocks[i].kind === 'p' && (blocks[i] as Paragraph).list) { items.push(blocks[i] as Paragraph); i += 1; }
      i -= 1;
      for (let at = 0; at < items.length;) { const [html, next] = htmlList(items, at, items[at].list!.level); out.push(html); at = next; }
    } else {
      out.push(`<p>${htmlInline(block.spans)}</p>`);
    }
  }
  return out.join('\n');
}
export function docxToHtml(model: DocxModel, title: string): string {
  const notes = model.notes.length ? `\n<hr>\n<section class="notes">${model.notes.map(n => `<div class="note"><span>[${esc(n.label)}]</span> ${blocksToHtml(n.blocks)}</div>`).join('\n')}</section>` : '';
  const style = 'body{font-family:Calibri,Carlito,"Segoe UI",Helvetica,Arial,sans-serif;font-size:11pt;line-height:1.45;color:#111;background:#fff;max-width:17cm;margin:1.5cm auto;padding:0 1cm}h1,h2,h3,h4,h5,h6{line-height:1.2;margin:1.2em 0 .4em;break-after:avoid}h1{font-size:20pt}h2{font-size:15pt}h3{font-size:12.5pt}h4,h5,h6{font-size:11pt}p{margin:0 0 .7em;white-space:pre-wrap;tab-size:8}ul,ol{margin:0 0 .7em;padding-left:1.6em}li{margin:.15em 0}table{border-collapse:collapse;margin:.8em 0;width:100%}td{border:1px solid #777;padding:4px 7px;vertical-align:top}td p:last-child{margin-bottom:0}tr{break-inside:avoid}a{color:#1a4fa0}.notes{font-size:9.5pt}.note p{display:inline}.print-note{font:13px/1.4 system-ui,sans-serif;background:#f1f4ea;border:1px solid #c9d3b6;border-radius:6px;padding:8px 12px;margin:0 0 1.5em}@page{margin:2cm}@media print{body{max-width:none;margin:0;padding:0}.print-note{display:none}}';
  return `<!DOCTYPE html>\n<html lang="und">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc(title)}</title>\n<style>${style}</style>\n</head>\n<body>\n<p class="print-note">Text and tables from ${esc(title)}. Fonts, images and page breaks of the original are not reproduced. To print or save as PDF, use your browser's Print command (Ctrl+P or Cmd+P).</p>\n${blocksToHtml(model.blocks)}${notes}\n</body>\n</html>\n`;
}
