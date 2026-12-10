// A small, dependency-free XML reader that works inside a web worker (no DOMParser there).
// It understands everything Office Open XML parts use: elements, attributes, text, CDATA, comments,
// processing instructions and character references. It does not resolve external entities, so a
// document can never make it fetch anything.

export interface XmlElement {
  name: string;
  attrs: Record<string, string>;
  children: (XmlElement | string)[];
}

export interface XmlHandlers {
  open?: (name: string, attrs: Record<string, string>, selfClosing: boolean) => void;
  close?: (name: string) => void;
  text?: (text: string) => void;
}

const NAMED: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

export function decodeEntities(value: string): string {
  if (!value.includes('&')) return value;
  return value.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (whole, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }
    return NAMED[body] ?? whole;
  });
}

export function escapeXml(value: string): string {
  // Characters XML 1.0 cannot carry at all are dropped, otherwise Office refuses the whole file.
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function parseAttributes(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source))) attrs[m[1]] = decodeEntities(m[2] ?? m[3] ?? '');
  return attrs;
}

/** Walks the document once and reports elements and text in order. */
export function scanXml(xml: string, handlers: XmlHandlers): void {
  const length = xml.length;
  let i = 0;
  while (i < length) {
    const lt = xml.indexOf('<', i);
    if (lt < 0) { if (handlers.text && i < length) handlers.text(decodeEntities(xml.slice(i))); break; }
    if (lt > i && handlers.text) handlers.text(decodeEntities(xml.slice(i, lt)));
    if (xml.startsWith('<!--', lt)) { const end = xml.indexOf('-->', lt + 4); i = end < 0 ? length : end + 3; continue; }
    if (xml.startsWith('<![CDATA[', lt)) {
      const end = xml.indexOf(']]>', lt + 9);
      if (handlers.text) handlers.text(xml.slice(lt + 9, end < 0 ? length : end));
      i = end < 0 ? length : end + 3;
      continue;
    }
    if (xml.startsWith('<?', lt)) { const end = xml.indexOf('?>', lt + 2); i = end < 0 ? length : end + 2; continue; }
    if (xml.startsWith('<!', lt)) { const end = xml.indexOf('>', lt + 2); i = end < 0 ? length : end + 1; continue; }
    // Find the end of the tag, skipping any ">" inside a quoted attribute value.
    let end = lt + 1;
    let quote = '';
    while (end < length) {
      const ch = xml[end];
      if (quote) { if (ch === quote) quote = ''; }
      else if (ch === '"' || ch === "'") quote = ch;
      else if (ch === '>') break;
      end += 1;
    }
    if (end >= length) break;
    if (xml[lt + 1] === '/') {
      handlers.close?.(xml.slice(lt + 2, end).trim());
    } else {
      const selfClosing = xml[end - 1] === '/';
      const body = xml.slice(lt + 1, selfClosing ? end - 1 : end);
      const space = body.search(/\s/);
      const name = space < 0 ? body : body.slice(0, space);
      handlers.open?.(name, space < 0 ? {} : parseAttributes(body.slice(space)), selfClosing);
      if (selfClosing) handlers.close?.(name);
    }
    i = end + 1;
  }
}

/** Builds the whole tree. Meant for the small parts of a document; sheets are scanned instead. */
export function parseXml(xml: string): XmlElement {
  const root: XmlElement = { name: '#document', attrs: {}, children: [] };
  const stack: XmlElement[] = [root];
  scanXml(xml, {
    open(name, attrs) {
      const element: XmlElement = { name, attrs, children: [] };
      stack[stack.length - 1].children.push(element);
      stack.push(element);
    },
    close(name) {
      // Tolerate a stray closing tag instead of losing the rest of the document.
      for (let depth = stack.length - 1; depth > 0; depth -= 1) {
        if (stack[depth].name === name) { stack.length = depth; return; }
      }
    },
    text(text) { stack[stack.length - 1].children.push(text); },
  });
  return root;
}

export const isElement = (node: XmlElement | string): node is XmlElement => typeof node !== 'string';
export const elements = (node: XmlElement): XmlElement[] => node.children.filter(isElement);
/** The element name without its namespace prefix. */
export const local = (name: string): string => { const colon = name.indexOf(':'); return colon < 0 ? name : name.slice(colon + 1); };
export const child = (node: XmlElement | undefined, name: string): XmlElement | undefined => node?.children.find((c): c is XmlElement => isElement(c) && c.name === name);
export const childrenNamed = (node: XmlElement | undefined, name: string): XmlElement[] => (node ? elements(node).filter(c => c.name === name) : []);
export const childLocal = (node: XmlElement | undefined, name: string): XmlElement | undefined => node?.children.find((c): c is XmlElement => isElement(c) && local(c.name) === name);
export const childrenLocal = (node: XmlElement | undefined, name: string): XmlElement[] => (node ? elements(node).filter(c => local(c.name) === name) : []);
export function textContent(node: XmlElement | string): string {
  if (typeof node === 'string') return node;
  let out = '';
  for (const c of node.children) out += textContent(c);
  return out;
}
export function findAll(node: XmlElement, name: string, into: XmlElement[] = []): XmlElement[] {
  for (const c of node.children) {
    if (!isElement(c)) continue;
    if (c.name === name) into.push(c);
    findAll(c, name, into);
  }
  return into;
}
/** Reads an attribute by its local name, whatever prefix the writer used. */
export function attr(node: XmlElement | undefined, name: string): string | undefined {
  if (!node) return undefined;
  if (name in node.attrs) return node.attrs[name];
  for (const key of Object.keys(node.attrs)) if (local(key) === name) return node.attrs[key];
  return undefined;
}
