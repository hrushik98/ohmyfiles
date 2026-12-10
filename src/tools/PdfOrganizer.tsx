import { useEffect, useRef, useState } from 'react';
import { engine } from '../processing/engine-registry';
import './pdf-organizer.css';

/** One page of the result: which original page it shows and how far it is turned clockwise. */
interface Item { key: string; index: number; rotate: number }

/**
 * Page grid for Organize PDF. Every change is written to the `pages` option as JSON ([{index, rotate}, ...]);
 * the option stays empty while previews load or when no page is left, which keeps the run button disabled.
 */
export function PdfOrganizer({ file, set }: { file: File; set: (key: string, value: string) => void }) {
  const [previews, setPreviews] = useState<string[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [error, setError] = useState('');
  const dragged = useRef<number | null>(null);
  const counter = useRef(0);

  const original = (count: number) => Array.from({ length: count }, (_, index) => ({ key: `p${index}`, index, rotate: 0 }));
  const update = (next: Item[]) => {
    setItems(next);
    set('pages', next.length ? JSON.stringify(next.map(({ index, rotate }) => ({ index, rotate }))) : '');
  };

  useEffect(() => {
    let active = true;
    const urls: string[] = [];
    const id = `${Date.now()}-${crypto.randomUUID()}`;
    setState('loading');
    setError('');
    set('pages', '');
    engine.process({ id, toolId: 'pdf-to-jpg', inputs: [file], options: { dpi: 72 } }, () => {}).then(result => {
      if (!active) return;
      urls.push(...result.files.map(f => URL.createObjectURL(f.blob)));
      setPreviews(urls);
      update(original(urls.length));
      setState('ready');
    }).catch(e => {
      if (!active) return;
      setError(e instanceof Error ? e.message : 'Page previews could not be made.');
      setState('failed');
    });
    return () => { active = false; void engine.cancel(id); urls.forEach(url => URL.revokeObjectURL(url)); };
  }, [file]);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    const next = [...items];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    update(next);
  };
  const rotate = (at: number) => update(items.map((item, i) => i === at ? { ...item, rotate: (item.rotate + 90) % 360 } : item));
  const duplicate = (at: number) => { const next = [...items]; next.splice(at + 1, 0, { ...items[at], key: `c${++counter.current}` }); update(next); };
  const remove = (at: number) => update(items.filter((_, i) => i !== at));

  if (state === 'loading') return <div className="pdf-organizer"><p className="small" role="status">Making page previews…</p></div>;
  if (state === 'failed') return <div className="pdf-organizer"><p className="error">Page previews could not be made, so the pages cannot be arranged. {error}</p></div>;
  const changed = items.length !== previews.length || items.some((item, i) => item.index !== i || item.rotate !== 0);
  return (
    <div className="pdf-organizer">
      <div className="pdf-organizer-head">
        <h3>Arrange pages</h3>
        <span className="small">{items.length} of {previews.length} {previews.length === 1 ? 'page' : 'pages'}{new Set(items.map(item => item.index)).size < items.length ? ' (with copies)' : ''}</span>
        <button type="button" className="text-button" disabled={!changed} onClick={() => update(original(previews.length))}>Reset</button>
      </div>
      <p className="small">Drag a page, or use its buttons, to move, turn, copy or remove it.</p>
      {items.length ? <ol className="pdf-organizer-grid">
        {items.map((item, i) => {
          const label = `page ${item.index + 1}${items.filter(other => other.index === item.index).length > 1 ? ` (copy ${items.slice(0, i + 1).filter(other => other.index === item.index).length})` : ''}`;
          return <li key={item.key} className="pdf-organizer-card" draggable
            onDragStart={e => { dragged.current = i; e.dataTransfer.effectAllowed = 'move'; }}
            onDragOver={e => e.preventDefault()}
            onDrop={e => { e.preventDefault(); if (dragged.current !== null) move(dragged.current, i); dragged.current = null; }}>
            <div className="pdf-organizer-thumb"><img src={previews[item.index]} alt={`Preview of ${label}`} style={{ transform: `rotate(${item.rotate}deg)` }} /></div>
            <div className="pdf-organizer-caption"><strong>{i + 1}</strong><span>Page {item.index + 1}{item.rotate ? ` · ${item.rotate}°` : ''}</span></div>
            <div className="pdf-organizer-actions">
              <button type="button" className="secondary" aria-label={`Move ${label} earlier`} title="Move earlier" disabled={i === 0} onClick={() => move(i, i - 1)}>←</button>
              <button type="button" className="secondary" aria-label={`Turn ${label} clockwise`} title="Turn clockwise" onClick={() => rotate(i)}>Turn</button>
              <button type="button" className="secondary" aria-label={`Move ${label} later`} title="Move later" disabled={i === items.length - 1} onClick={() => move(i, i + 1)}>→</button>
              <button type="button" className="secondary" aria-label={`Copy ${label}`} title="Copy" onClick={() => duplicate(i)}>Copy</button>
              <button type="button" className="secondary danger" aria-label={`Remove ${label}`} title="Remove" onClick={() => remove(i)}>Remove</button>
            </div>
          </li>;
        })}
      </ol> : <p className="error">Every page is removed. Keep at least one page, or press Reset.</p>}
    </div>
  );
}
