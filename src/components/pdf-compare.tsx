import { useEffect, useState } from 'react';
import { engine } from '../processing/engine-registry';
import './pdf-tools.css';

type Meta = { numPages1: number; numPages2: number; text1: string; text2: string; changedRatio: number; changed: boolean };
type Rendered = { page1: string | null; page2: string | null; diff: string; meta: Meta };
type Mode = 'side' | 'differences' | 'text';
type Segment = { kind: 'same' | 'removed' | 'added'; text: string };

/** Word-level difference between two texts (longest common subsequence of words). */
export function diffWords(before: string, after: string): Segment[] | null {
  const a = before.match(/\S+\s*/g) ?? [], b = after.match(/\S+\s*/g) ?? [];
  if (a.length * b.length > 4_000_000) return null;
  const wa = a.map(token => token.trim()), wb = b.map(token => token.trim());
  const width = b.length + 1;
  const table = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) table[i * width + j] = wa[i] === wb[j] ? table[(i + 1) * width + j + 1] + 1 : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
  const segments: Segment[] = [];
  const push = (kind: Segment['kind'], text: string) => { const last = segments[segments.length - 1]; if (last?.kind === kind) last.text += text; else segments.push({ kind, text }); };
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && wa[i] === wb[j]) { push('same', a[i]); i++; j++; }
    // On a tie, removed words come before the words that replace them.
    else if (i < a.length && (j === b.length || table[(i + 1) * width + j] >= table[i * width + j + 1])) { push('removed', a[i]); i++; }
    else { push('added', b[j]); j++; }
  }
  return segments;
}

export function PdfComparer({ files }: { files: File[] }) {
  const [page1, setPage1] = useState(1);
  const [page2, setPage2] = useState(1);
  const [mode, setMode] = useState<Mode>('side');
  const [rendered, setRendered] = useState<Rendered | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [a, b] = files;

  useEffect(() => { setPage1(1); setPage2(1); }, [a, b]);
  useEffect(() => {
    if (!a || !b) return;
    let active = true;
    const urls: string[] = [];
    const id = Date.now() + '-' + crypto.randomUUID();
    setLoading(true);
    setError('');
    engine.process({ id, toolId: 'pdf-compare-render', inputs: [a, b], options: { page1, page2, dpi: 150 } }, () => {}).then(async result => {
      if (!active) return;
      const url = (name: string) => { const file = result.files.find(f => f.name === name); if (!file) return null; const local = URL.createObjectURL(file.blob); urls.push(local); return local; };
      const meta = JSON.parse(await result.files.find(f => f.name === 'meta.json')!.blob.text()) as Meta;
      if (!active) return;
      setRendered({ page1: url('page1.jpg'), page2: url('page2.jpg'), diff: url('diff.png')!, meta });
      setLoading(false);
    }).catch((reason: unknown) => {
      if (!active) return;
      setError(reason instanceof Error ? reason.message : 'These PDFs could not be compared.');
      setLoading(false);
    });
    return () => { active = false; void engine.cancel(id); urls.forEach(url => URL.revokeObjectURL(url)); };
  }, [a, b, page1, page2]);

  if (!a || !b) return <p className="device-note pdf-compare-note">Add a second PDF to compare the two.</p>;
  const meta = rendered?.meta;
  const segments = meta && mode === 'text' ? diffWords(meta.text1, meta.text2) : null;
  const pager = (label: string, file: File, page: number, total: number | undefined, setPage: (n: number) => void) => (
    <div className="pdf-compare-file">
      <small>{label}</small>
      <strong title={file.name}>{file.name}</strong>
      <div className="pdf-compare-pager">
        <button className="secondary" aria-label={`Previous page of ${label}`} disabled={page <= 1} onClick={() => setPage(page - 1)}>‹</button>
        <span aria-live="polite">Page {page} of {total ?? '...'}</span>
        <button className="secondary" aria-label={`Next page of ${label}`} disabled={!total || page >= total} onClick={() => setPage(page + 1)}>›</button>
      </div>
    </div>
  );

  return (
    <section className="pdf-compare" aria-label="Comparison">
      {files.length > 2 && <p className="device-note">Only the first two PDFs are compared. Use the arrows above to choose which two.</p>}
      <div className="pdf-compare-files">
        {pager('A', a, page1, meta?.numPages1, setPage1)}
        {pager('B', b, page2, meta?.numPages2, setPage2)}
      </div>
      <div className="pdf-compare-modes" role="group" aria-label="View">
        {([['side', 'Side by side'], ['differences', 'Differences'], ['text', 'Text changes']] as [Mode, string][]).map(([value, name]) => <button key={value} className={mode === value ? 'primary' : 'secondary'} aria-pressed={mode === value} onClick={() => setMode(value)}>{name}</button>)}
      </div>
      {error ? <p className="error" role="alert">{error}</p> : !rendered || loading ? <p className="pdf-compare-status" role="status">Rendering pages...</p> : <>
        <p className={'pdf-compare-status' + (rendered.meta.changed ? ' changed' : '')} role="status">{rendered.meta.changed ? `These pages differ: ${rendered.meta.changedRatio < 0.001 ? 'under 0.1%' : (rendered.meta.changedRatio * 100).toFixed(1) + '%'} of the page changed.` : 'No visible differences on these pages.'}</p>
        {mode === 'side' && <div className="pdf-compare-pages">
          {[rendered.page1, rendered.page2].map((url, i) => <figure key={i}>{url ? <img src={url} alt={`${i ? 'B' : 'A'}, page ${i ? page2 : page1}`} /> : <div className="pdf-compare-missing">No page {i ? page2 : page1}</div>}<figcaption>{i ? 'B' : 'A'}</figcaption></figure>)}
        </div>}
        {mode === 'differences' && <figure className="pdf-compare-diff">
          <img src={rendered.diff} alt="Both pages laid over each other with the differences marked" />
          <figcaption><span className="swatch removed" />Only in A <span className="swatch added" />Only in B <span className="swatch same" />Same in both</figcaption>
        </figure>}
        {mode === 'text' && <div className="pdf-compare-text">
          {!meta!.text1 && !meta!.text2 ? <p className="small">Neither page has selectable text. Scanned pages can only be compared visually.</p>
            : segments ? <p>{segments.map((segment, i) => segment.kind === 'same' ? <span key={i}>{segment.text}</span> : segment.kind === 'removed' ? <del key={i} title="Only in A">{segment.text}</del> : <ins key={i} title="Only in B">{segment.text}</ins>)}</p>
            : <p className="small">These pages have too much text to compare word by word.</p>}
          {segments && !segments.some(segment => segment.kind !== 'same') && (meta!.text1 || meta!.text2) && <p className="small">The text on these pages is the same.</p>}
        </div>}
      </>}
      <p className="small">Everything is compared on this device. Use the button below for a PDF report with the differences on every page marked.</p>
    </section>
  );
}
