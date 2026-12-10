import React, { useEffect, useRef, useState } from 'react';
import './mask-editor.css';

type Setter = (key: string, value: string | number | boolean) => void;

/** Longest side of the painting surface. The worker scales the mask up to the real picture size. */
const MAX_SIDE = 800;
const HISTORY = 15;

/**
 * Paint over the part of a picture to remove. The paint is drawn on top of the picture,
 * and saved for the worker as a black and white mask (white = remove) in options.maskDataUrl.
 */
export function MaskEditor({ file, maskFile, set }: { file: File; maskFile?: File; set: Setter }) {
  const [brush, setBrush] = useState(24);
  const [erase, setErase] = useState(false);
  const [painted, setPainted] = useState(0);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [steps, setSteps] = useState({ undo: 0, redo: 0 });
  const picture = useRef<HTMLCanvasElement>(null);
  const mask = useRef<HTMLCanvasElement>(null);
  const undo = useRef<ImageData[]>([]);
  const redo = useRef<ImageData[]>([]);
  const last = useRef<{ x: number; y: number } | null>(null);
  const context = () => mask.current?.getContext('2d', { willReadFrequently: true }) ?? null;
  const sync = () => setSteps({ undo: undo.current.length, redo: redo.current.length });

  useEffect(() => {
    let cancelled = false;
    undo.current = []; redo.current = []; sync(); setPainted(0); setSize(null); set('maskDataUrl', '');
    void createImageBitmap(file).then(bitmap => {
      if (cancelled || !picture.current || !mask.current) { bitmap.close(); return; }
      const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
      const w = Math.max(1, Math.round(bitmap.width * scale)), h = Math.max(1, Math.round(bitmap.height * scale));
      for (const canvas of [picture.current, mask.current]) { canvas.width = w; canvas.height = h; }
      picture.current.getContext('2d')?.drawImage(bitmap, 0, 0, w, h);
      setBrush(Math.max(4, Math.round(Math.min(w, h) / 12)));
      setSize({ w: bitmap.width, h: bitmap.height });
      bitmap.close();
    }).catch(() => { /* validation and the worker report unreadable pictures */ });
    return () => { cancelled = true; };
  }, [file]);

  /** Turns the paint into a pure black and white mask and hands it to the tool options. */
  const publish = () => {
    const canvas = mask.current, ctx = context();
    if (!canvas || !ctx) return;
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height), data = image.data;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) { const on = data[i + 3] >= 128; if (on) count++; data[i] = data[i + 1] = data[i + 2] = on ? 255 : 0; data[i + 3] = 255; }
    setPainted(count);
    if (!count) { set('maskDataUrl', ''); return; }
    const out = document.createElement('canvas');
    out.width = canvas.width; out.height = canvas.height;
    out.getContext('2d')?.putImageData(image, 0, 0);
    set('maskDataUrl', out.toDataURL('image/png'));
  };
  const remember = () => {
    const canvas = mask.current, ctx = context();
    if (!canvas || !ctx) return;
    undo.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    if (undo.current.length > HISTORY) undo.current.shift();
    redo.current = [];
    sync();
  };
  const step = (from: React.MutableRefObject<ImageData[]>, to: React.MutableRefObject<ImageData[]>) => {
    const canvas = mask.current, ctx = context(), image = from.current.pop();
    if (!canvas || !ctx || !image) return;
    to.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    ctx.putImageData(image, 0, 0);
    sync(); publish();
  };
  const point = (e: React.PointerEvent) => {
    const canvas = mask.current!, box = canvas.getBoundingClientRect();
    return { x: (e.clientX - box.left) / box.width * canvas.width, y: (e.clientY - box.top) / box.height * canvas.height };
  };
  const stroke = (e: React.PointerEvent) => {
    const ctx = context();
    if (!ctx || !last.current) return;
    const next = point(e);
    ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
    ctx.strokeStyle = '#ff2d95'; ctx.lineWidth = brush; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(last.current.x, last.current.y); ctx.lineTo(next.x, next.y); ctx.stroke();
    last.current = next;
  };
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      // Shortcuts must not fire while someone types in a field.
      if (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '[') setBrush(b => Math.max(2, b - 4));
      if (e.key === ']') setBrush(b => Math.min(200, b + 4));
      if (e.key.toLowerCase() === 'e') setErase(v => !v);
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, []);

  if (maskFile) return <div className="mask-editor"><h3>Paint what to remove.</h3><p>Using {maskFile.name} as the mask: its white areas will be removed from {file.name}. To paint the mask here instead, select only the picture.</p></div>;
  const status = !size ? 'Loading the picture.' : painted ? `${Math.round(painted / (mask.current!.width * mask.current!.height) * 1000) / 10}% of the picture is marked.` : 'Nothing is marked yet.';
  return <div className="mask-editor">
    <h3>Paint what to remove.</h3>
    <p>Paint over the object with your mouse or finger. The pink area is rebuilt from the pixels around it. <span role="status">{status}</span></p>
    <div className="mask-stage"><div className="mask-frame">
      <canvas ref={picture} aria-hidden="true" />
      <canvas ref={mask} className="mask-paint" aria-label="Mask painting area" style={{ cursor: 'crosshair' }}
        onPointerDown={e => { if (!size || e.button !== 0) return; e.currentTarget.setPointerCapture(e.pointerId); remember(); last.current = point(e); stroke(e); }}
        onPointerMove={stroke}
        onPointerUp={() => { if (last.current) { last.current = null; publish(); } }}
        onPointerCancel={() => { if (last.current) { last.current = null; publish(); } }} />
    </div></div>
    <div className="mask-tools">
      <label className="mask-brush">Brush size<input type="range" min={2} max={200} value={brush} onChange={e => setBrush(Number(e.target.value))} /><input type="number" aria-label="Brush size in pixels" min={2} max={200} value={brush} onChange={e => setBrush(Math.min(200, Math.max(2, Number(e.target.value) || 2)))} /></label>
      <label className="checkbox"><input type="checkbox" checked={erase} onChange={e => setErase(e.target.checked)} />Eraser</label>
      <button className="secondary" disabled={!steps.undo} onClick={() => step(undo, redo)}>Undo</button>
      <button className="secondary" disabled={!steps.redo} onClick={() => step(redo, undo)}>Redo</button>
      <button className="secondary" disabled={!painted} onClick={() => { const canvas = mask.current, ctx = context(); if (!canvas || !ctx) return; remember(); ctx.clearRect(0, 0, canvas.width, canvas.height); publish(); }}>Clear mask</button>
    </div>
    <p className="mask-keys">Keyboard: [ and ] change the brush size, E switches the eraser.</p>
  </div>;
}
