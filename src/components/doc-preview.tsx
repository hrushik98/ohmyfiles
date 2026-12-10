import { useEffect, useRef, useState } from 'react';
import './doc-tools.css';

// The preview page is plain HTML and CSS written by the document worker: no scripts, no remote files.
// It is shown inside a shadow root so its styles and the app's styles cannot touch each other.
function fill(root: ShadowRoot, html: string, onScreen: boolean) {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const style = document.createElement('style');
  const own = Array.from(parsed.querySelectorAll('style'), s => s.textContent ?? '').join('\n').replace(/(^|[},])\s*body\s*\{/g, '$1.doc-body{');
  style.textContent = own + (onScreen ? '\n.doc-body{margin:0;max-width:none;padding:24px 28px;overflow-wrap:anywhere}.print-note{display:none}table{display:block;overflow-x:auto;width:auto}@media (max-width:520px){.doc-body{padding:16px}}' : '\n.doc-body{margin:0;max-width:none;padding:0}.print-note{display:none}');
  const body = document.createElement('div');
  body.className = 'doc-body';
  body.append(...Array.from(parsed.body.childNodes, node => document.importNode(node, true)));
  root.replaceChildren(style, body);
}

export function DocPreview({ file }: { file: Blob }) {
  const paper = useRef<HTMLDivElement>(null);
  const [html, setHtml] = useState('');
  useEffect(() => { let live = true; void file.text().then(text => { if (live) setHtml(text); }); return () => { live = false; }; }, [file]);
  useEffect(() => { if (paper.current && html) fill(paper.current.shadowRoot ?? paper.current.attachShadow({ mode: 'open' }), html, true); }, [html]);
  function print() {
    // Print only the document: a copy is placed directly under <body> and everything else is hidden for the print.
    const holder = document.createElement('div');
    holder.className = 'doc-print-root';
    fill(holder.attachShadow({ mode: 'open' }), html, false);
    document.body.append(holder);
    document.body.classList.add('printing-document');
    const done = () => { holder.remove(); document.body.classList.remove('printing-document'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
  }
  return <section className="doc-preview-panel" aria-label="Print preview">
    <div className="doc-preview-bar"><div><h3>Print preview</h3><p>Choose "Save as PDF" in the print dialog to make a PDF.</p></div><button className="primary" disabled={!html} onClick={print}>Print or save as PDF</button></div>
    <div className="doc-preview-paper" ref={paper} data-testid="doc-preview-paper" tabIndex={0}/>
  </section>;
}
