// Reads and removes the hidden personal details of Office files (DOCX, XLSX).
import { strFromU8, strToU8 } from 'fflate';
import { type XmlElement, attr, elements, findAll, local, parseXml, textContent } from './xml';

const text = (files: Record<string, Uint8Array>, path: string) => (files[path] ? strFromU8(files[path]) : undefined);
const firstElement = (xml: string): XmlElement | undefined => elements(parseXml(xml))[0];

export function officeKind(files: Record<string, Uint8Array>): 'Word document' | 'Excel workbook' | 'PowerPoint presentation' | '' {
  const names = Object.keys(files);
  if (names.some(n => n.startsWith('word/'))) return 'Word document';
  if (names.some(n => n.startsWith('xl/'))) return 'Excel workbook';
  if (names.some(n => n.startsWith('ppt/'))) return 'PowerPoint presentation';
  return '';
}

function flatProperties(xml: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  const root = xml ? firstElement(xml) : undefined;
  if (!root) return out;
  for (const node of elements(root)) {
    const nested = elements(node);
    const value = nested.length ? findAll(node, 'vt:lpstr').map(textContent).filter(Boolean).join(', ') : textContent(node).trim();
    if (value) out[local(node.name)] = value.slice(0, 2000);
  }
  return out;
}
function customProperties(xml: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  const root = xml ? firstElement(xml) : undefined;
  if (!root) return out;
  for (const node of elements(root)) {
    const name = attr(node, 'name');
    if (name) out[name] = textContent(node).trim().slice(0, 2000);
  }
  return out;
}

const unique = (values: (string | undefined)[]) => [...new Set(values.map(v => (v ?? '').trim()).filter(Boolean))];
function attributeValues(xml: string, name: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`\\s${name}="([^"]*)"`, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) out.push(m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;/g, "'"));
  return out;
}
const count = (xml: string | undefined, pattern: RegExp) => (xml ? (xml.match(pattern) ?? []).length : 0);

/** A link to a file, as opposed to a web address or another app (http, mailto and so on). A drive letter such as C: is not a scheme. */
const isFileLink = (target: string) => /^file:/i.test(target) || !/^[A-Za-z][A-Za-z0-9+.-]+:/.test(target);
/** A file link that also says where the file sits: a file: URL, a drive, a network share or any folder path. */
const isLocalPath = (target: string) => isFileLink(target) && fileNameOf(target) !== target;
/** The last piece of a path, with either kind of slash. */
const fileNameOf = (target: string) => target.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? '';

export function readMetadata(files: Record<string, Uint8Array>, fileName: string, size: number) {
  const names = Object.keys(files);
  const kind = officeKind(files);
  if (!kind) throw new Error('CORRUPTED_FILE: This file is not a Word or Excel document. It may be another kind of file saved with an Office name.');
  const core = flatProperties(text(files, 'docProps/core.xml'));
  const app = flatProperties(text(files, 'docProps/app.xml'));
  const custom = customProperties(text(files, 'docProps/custom.xml'));
  const wordParts = names.filter(n => /^word\/[^/]+\.xml$/.test(n)).map(n => text(files, n)!);
  const reviewAuthors = unique(wordParts.flatMap(xml => attributeValues(xml, 'w:author')));
  const documentXml = text(files, 'word/document.xml');
  const sheetCommentAuthors = unique(names.filter(n => /^xl\/comments\d*\.xml$/.test(n)).flatMap(n => findAll(parseXml(text(files, n)!), 'author').map(textContent)));
  const persons = unique(names.filter(n => /^(xl\/persons\/|word\/people\.xml)/.test(n)).flatMap(n => [...attributeValues(text(files, n)!, 'displayName'), ...attributeValues(text(files, n)!, 'w15:author')]));
  const localPaths = unique([
    ...attributeValues(text(files, 'xl/workbook.xml') ?? '', 'url'),
    ...names.filter(n => n.endsWith('.rels')).flatMap(n => findAll(parseXml(text(files, n)!), 'Relationship').filter(r => r.attrs.TargetMode === 'External' && isLocalPath(r.attrs.Target ?? '')).map(r => r.attrs.Target)),
  ]);
  const linkedFiles = unique(names.filter(n => n.endsWith('.rels')).flatMap(n => findAll(parseXml(text(files, n)!), 'Relationship').filter(r => r.attrs.TargetMode === 'External' && r.attrs.Target && isFileLink(r.attrs.Target)).map(r => fileNameOf(r.attrs.Target))));
  const externalLinks = unique(names.filter(n => n.endsWith('.rels')).flatMap(n => findAll(parseXml(text(files, n)!), 'Relationship').filter(r => r.attrs.TargetMode === 'External' && /^https?:/i.test(r.attrs.Target ?? '')).map(r => r.attrs.Target)));
  const hasMacros = names.some(n => /vbaProject\.bin$/i.test(n));
  const people = unique([core.creator, core.lastModifiedBy, app.Manager, ...reviewAuthors, ...sheetCommentAuthors, ...persons]);
  return {
    file: fileName,
    size,
    kind,
    summary: {
      author: core.creator ?? '',
      lastModifiedBy: core.lastModifiedBy ?? '',
      created: core.created ?? '',
      modified: core.modified ?? '',
      company: app.Company ?? '',
      application: [app.Application, app.AppVersion].filter(Boolean).join(' '),
      peopleNamed: people,
    },
    properties: { core, app, custom },
    hidden: {
      comments: count(text(files, 'word/comments.xml'), /<w:comment\b/g) + names.filter(n => /^xl\/comments\d*\.xml$/.test(n)).reduce((n, p) => n + count(text(files, p), /<comment\b/g), 0),
      trackedChanges: count(documentXml, /<w:(ins|del|moveFrom|moveTo)\b/g),
      reviewAuthors: unique([...reviewAuthors, ...sheetCommentAuthors]),
      customXmlParts: names.filter(n => /^customXml\/item\d+\.xml$/.test(n)).length,
      thumbnail: names.some(n => /^docProps\/thumbnail\./i.test(n)),
      hiddenSheets: attributeValuesOfHiddenSheets(text(files, 'xl/workbook.xml')),
      localPaths,
      linkedFiles,
      externalLinks,
      embeddedFiles: names.filter(n => /\/embeddings\//.test(n)).length,
      macros: hasMacros,
    },
    notes: [
      hasMacros ? 'This file contains macros. They were not run.' : 'No macros found.',
      'The file was read as a ZIP archive on this device. Nothing in it was run and no link was opened.',
      'Use Strip Document Metadata to export a copy without these details.',
    ],
  };
}
function attributeValuesOfHiddenSheets(workbookXml: string | undefined): string[] {
  if (!workbookXml) return [];
  return findAll(parseXml(workbookXml), 'sheet').filter(s => /hidden/i.test(attr(s, 'state') ?? '')).map(s => attr(s, 'name') ?? '');
}

const ownerOfRels = (relsPath: string) => relsPath.replace(/(^|\/)_rels\/([^/]*)\.rels$/, '$1$2');
function resolveTarget(ownerPath: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = ownerPath.split('/').slice(0, -1);
  for (const piece of target.split('/')) { if (piece === '..') parts.pop(); else if (piece && piece !== '.') parts.push(piece); }
  return parts.join('/');
}

/**
 * Returns a copy without document properties, custom XML, macros, the thumbnail and the names of
 * people. The parts that are removed are also removed from the package's content type list and
 * relationship lists, so Office does not find dangling references.
 * Links to other files stay, but a link that includes a folder (file:///C:/Users/name/Budget.xlsx,
 * ..\name\Budget.xlsx) is cut down to the file name. Office then looks for that file
 * next to the document, and the values it last read from it are still stored in the document.
 */
export function stripMetadata(files: Record<string, Uint8Array>): { files: Record<string, Uint8Array>; removed: string[] } {
  if (!officeKind(files)) throw new Error('CORRUPTED_FILE: This file is not a Word or Excel document. It may be another kind of file saved with an Office name.');
  const removed = new Set<string>();
  for (const name of Object.keys(files)) {
    if (/^docProps\//i.test(name) || /^customXml\//i.test(name) || /(^|\/)vbaProject\.bin$/i.test(name) || /(^|\/)vbaData\.xml$/i.test(name) || name === 'word/people.xml' || /^xl\/persons\//.test(name)) removed.add(name);
  }
  // Relationship files that belong to a removed part go too.
  for (const name of Object.keys(files)) if (name.endsWith('.rels') && removed.has(ownerOfRels(name))) removed.add(name);
  const out: Record<string, Uint8Array> = {};
  for (const [name, data] of Object.entries(files)) {
    if (removed.has(name)) continue;
    if (name.endsWith('/')) continue;
    if (name === '[Content_Types].xml') {
      out[name] = strToU8(strFromU8(data).replace(/<Override\b[^>]*?PartName="([^"]*)"[^>]*?\/>/g, (whole, part: string) => (removed.has(decodeURIComponent(part).replace(/^\//, '')) ? '' : whole)));
    } else if (name.endsWith('.rels')) {
      const owner = ownerOfRels(name);
      out[name] = strToU8(strFromU8(data).replace(/<Relationship\b[^>]*?\/>/g, whole => {
        const target = /\sTarget="([^"]*)"/.exec(whole)?.[1] ?? '';
        const type = /\sType="([^"]*)"/.exec(whole)?.[1] ?? '';
        if (/\/attachedTemplate$/.test(type)) return '';
        if (/TargetMode="External"/.test(whole)) return isLocalPath(target) ? whole.replace(/(\sTarget=")[^"]*(")/, (_, before: string, after: string) => before + fileNameOf(target) + after) : whole;
        return removed.has(resolveTarget(owner, target.replace(/&amp;/g, '&'))) ? '' : whole;
      }));
    } else if (/^word\/.*\.xml$/.test(name)) {
      let xml = strFromU8(data);
      const before = xml;
      xml = xml.replace(/(\sw:author=")[^"]*(")/g, '$1Author$2').replace(/(\sw:initials=")[^"]*(")/g, '$1A$2');
      if (name === 'word/settings.xml') xml = xml.replace(/<w:attachedTemplate\b[^>]*\/>/g, '');
      out[name] = xml === before ? data : strToU8(xml);
    } else if (name === 'xl/workbook.xml') {
      const xml = strFromU8(data);
      const cleaned = xml.replace(/<mc:AlternateContent\b[^>]*>(?:(?!<\/mc:AlternateContent>)[\s\S])*?<x15ac:absPath\b[\s\S]*?<\/mc:AlternateContent>/g, '').replace(/<x15ac:absPath\b[^>]*\/>/g, '');
      out[name] = cleaned === xml ? data : strToU8(cleaned);
    } else if (/^xl\/comments\d*\.xml$/.test(name)) {
      out[name] = strToU8(strFromU8(data).replace(/<author>[^<]*<\/author>/g, '<author>Author</author>'));
    } else {
      out[name] = data;
    }
  }
  return { files: out, removed: [...removed] };
}
