import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { engine } from '../processing/engine-registry';
import './pdf-tools.css';

/** A box in fractions of the page as displayed (0 to 1 from the top left). Page 0 means every page. */
export type RedactionBox = { page: number; x: number; y: number; width: number; height: number };

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const boxBetween = (page: number, a: { x: number; y: number }, b: { x: number; y: number }): RedactionBox => ({ page, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) });

export function PdfRedactor({ file, set }: { file: File; set: (key: string, value: string) => void }) {
  const [page, setPage] = useState(1);
  const [numPages, setNumPages] = useState(0);
  // The rendered page and its number; boxes can only be drawn once the page on screen is the current one.
  const [image, setImage] = useState<{ url: string; page: number } | null>(null);
  const [error, setError] = useState('');
  const [boxes, setBoxes] = useState<RedactionBox[]>([]);
  const [draft, setDraft] = useState<RedactionBox | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => { setPage(1); setNumPages(0); setBoxes([]); }, [file]);
  useEffect(() => { set('areas', JSON.stringify(boxes)); }, [boxes]);
  useEffect(() => {
    let active = true;
    let local = '';
    const id = Date.now() + '-' + crypto.randomUUID();
    setError('');
    setImage(null);
    engine.process({ id, toolId: 'pdf-page-render', inputs: [file], options: { page, dpi: 110 } }, () => {}).then(async result => {
      const meta = JSON.parse(await result.files.find(f => f.name === 'meta.json')!.blob.text()) as { numPages: number };
      if (!active) return;
      local = URL.createObjectURL(result.files.find(f => f.name === 'page.jpg')!.blob);
      setImage({ url: local, page });
      setNumPages(meta.numPages);
    }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'This page could not be shown.'); });
    return () => { active = false; void engine.cancel(id); if (local) URL.revokeObjectURL(local); };
  }, [file, page]);

  const point = (event: PointerEvent) => {
    const rect = stage.current!.getBoundingClientRect();
    return { x: clamp((event.clientX - rect.left) / rect.width), y: clamp((event.clientY - rect.top) / rect.height) };
  };
  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || image?.page !== page) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = point(event);
    setDraft(boxBetween(page, start.current, start.current));
  };
  const move = (event: PointerEvent) => { if (start.current) setDraft(boxBetween(page, start.current, point(event))); };
  const up = (event: PointerEvent) => {
    if (!start.current) return;
    const box = boxBetween(page, start.current, point(event));
    start.current = null;
    setDraft(null);
    // Ignore taps and slips; a real box is at least half a percent of the page in each direction.
    if (box.width > 0.005 && box.height > 0.005) setBoxes(list => [...list, box]);
  };
  const shown = boxes.map((box, index) => ({ box, index })).filter(({ box }) => box.page === 0 || box.page === page);
  const percent = (n: number) => `${n * 100}%`;

  return (
    <section className="pdf-redactor" aria-label="Redaction areas">
      <div className="pdf-redactor-bar">
        <button className="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page">Previous</button>
        <span aria-live="polite">Page {page} of {numPages || '...'}</span>
        <button className="secondary" disabled={!numPages || page >= numPages} onClick={() => setPage(page + 1)} aria-label="Next page">Next</button>
      </div>
      {error ? <p className="error" role="alert">{error}</p> : <div className="pdf-redactor-stage" ref={stage} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { start.current = null; setDraft(null); }} data-testid="redaction-page">
        {image?.page === page ? <img src={image.url} alt={`Page ${page}`} draggable={false} /> : <div className="pdf-redactor-loading" role="status">Rendering page...</div>}
        {shown.map(({ box, index }) => <span key={index} className="pdf-redactor-box" style={{ left: percent(box.x), top: percent(box.y), width: percent(box.width), height: percent(box.height) }} />)}
        {draft && <span className="pdf-redactor-box draft" style={{ left: percent(draft.x), top: percent(draft.y), width: percent(draft.width), height: percent(draft.height) }} />}
      </div>}
      <p className="small">Drag across the page to black out what should go. Everything under a box is removed for good when you save.</p>
      <div className="pdf-redactor-actions">
        <button className="secondary" onClick={() => setBoxes(list => [...list, { page, x: 0, y: 0, width: 1, height: 1 }])}>Black out this whole page</button>
        {boxes.length > 0 && <button className="text-button" onClick={() => setBoxes([])}>Remove all boxes</button>}
      </div>
      {boxes.length > 0 && <ol className="pdf-redactor-list" aria-label="Boxes to black out">
        {boxes.map((box, index) => <li key={index}>
          <span>Box {index + 1} {box.page === 0 ? 'on every page' : `on page ${box.page}`}</span>
          <label><input type="checkbox" checked={box.page === 0} onChange={event => setBoxes(list => list.map((item, i) => i === index ? { ...item, page: event.target.checked ? 0 : page } : item))} />Every page</label>
          <button className="text-button" onClick={() => setBoxes(list => list.filter((_, i) => i !== index))} aria-label={`Remove box ${index + 1}`}>Remove</button>
        </li>)}
      </ol>}
    </section>
  );
}
