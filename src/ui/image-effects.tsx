import React, { useEffect, useRef, useState } from 'react';
import type { ToolDefinition } from '../tools/registry';
import './image-effects.css';

type Options = Record<string, string | number | boolean>;
type Setter = (key: string, value: string | number | boolean) => void;
type Region = [number, number, number, number];

const EFFECT_SETTINGS = new Set(['image-blur-pixelate', 'image-borders', 'image-collage', 'image-sprite-sheet', 'image-palette', 'image-svg-rasterizer']);
export const hasImageEffectSettings = (id: string) => EFFECT_SETTINGS.has(id);

function readRegions(value: unknown): Region[] {
  try {
    const list: unknown = JSON.parse(String(value || '[]'));
    return Array.isArray(list) ? list.filter((r): r is Region => Array.isArray(r) && r.length === 4 && r.every(n => typeof n === 'number' && Number.isFinite(n))) : [];
  } catch { return []; }
}

/** Marks the areas to blur or pixelate: drag on the picture, or type exact pixel positions. */
export function RegionPicker({ file, options, set }: { file: File; options: Options; set: Setter }) {
  const [url, setUrl] = useState('');
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [draft, setDraft] = useState<Region | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const regions = readRegions(options.regions);
  const save = (next: Region[]) => set('regions', JSON.stringify(next));
  useEffect(() => { const next = URL.createObjectURL(file); setUrl(next); setSize(null); set('regions', '[]'); return () => URL.revokeObjectURL(next); }, [file]);
  const point = (e: React.PointerEvent) => {
    const box = frame.current!.getBoundingClientRect();
    return { x: Math.round(Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * size!.w), y: Math.round(Math.min(1, Math.max(0, (e.clientY - box.top) / box.height)) * size!.h) };
  };
  const between = (a: { x: number; y: number }, b: { x: number; y: number }): Region => [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(a.x - b.x), Math.abs(a.y - b.y)];
  const finish = () => { if (draft && draft[2] > 1 && draft[3] > 1) save([...regions, draft]); origin.current = null; setDraft(null); };
  const place = ([x, y, w, h]: Region): React.CSSProperties => ({ left: `${x / size!.w * 100}%`, top: `${y / size!.h * 100}%`, width: `${w / size!.w * 100}%`, height: `${h / size!.h * 100}%` });
  const edit = (index: number, part: number, value: number) => save(regions.map((r, i) => i === index ? r.map((n, j) => j === part ? Math.max(0, Math.round(value) || 0) : n) as Region : r));
  const addCentred = () => { if (size) save([...regions, [Math.round(size.w / 4), Math.round(size.h / 4), Math.round(size.w / 2), Math.round(size.h / 2)]]); };
  return <div className="region-picker">
    <h3>Mark what to hide.</h3>
    <p>{size ? `Drag on the picture to mark an area. You can mark several. The picture is ${size.w} x ${size.h} pixels.` : 'Loading the picture.'}</p>
    <div className="region-stage"><div className="region-frame" ref={frame}
      onPointerDown={e => { if (!size || e.button !== 0) return; e.currentTarget.setPointerCapture(e.pointerId); origin.current = point(e); setDraft(null); }}
      onPointerMove={e => { if (origin.current && size) setDraft(between(origin.current, point(e))); }}
      onPointerUp={finish} onPointerCancel={() => { origin.current = null; setDraft(null); }}>
      {url && <img src={url} alt="Picture to mark" draggable={false} onLoad={e => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />}
      {size && regions.map((r, i) => <span className="region-box" key={i} style={place(r)}><b>{i + 1}</b></span>)}
      {size && draft && <span className="region-box drafting" style={place(draft)} />}
    </div></div>
    {regions.map((r, i) => <div className="region-row" key={i} role="group" aria-label={`Area ${i + 1}`}>
      <strong>Area {i + 1}</strong>
      {(['Left', 'Top', 'Width', 'Height'] as const).map((label, part) => <label key={label}>{label}<input type="number" min={0} max={16384} aria-label={`Area ${i + 1} ${label.toLowerCase()} (px)`} value={r[part]} onChange={e => edit(i, part, Number(e.target.value))} /></label>)}
      <button className="text-button" aria-label={`Remove area ${i + 1}`} onClick={() => save(regions.filter((_, j) => j !== i))}>Remove</button>
    </div>)}
    <div className="region-actions"><button className="secondary" disabled={!size} onClick={addCentred}>Add an area</button>{regions.length > 0 && <button className="text-button" onClick={() => save([])}>Remove all areas</button>}</div>
  </div>;
}

/** Options for the image effect tools. Each tool shows only the options it really uses. */
export function ImageEffectSettings({ tool, options: o, set }: { tool: ToolDefinition; options: Options; set: Setter }) {
  const number = (key: string, label: string, min: number, max: number, step = 1) => <label>{label}<input type="number" value={Number(o[key] ?? 0)} min={min} max={max} step={step} onChange={e => set(key, Number(e.target.value))} /></label>;
  const select = (key: string, label: string, items: [string, string][]) => <label>{label}<select value={String(o[key])} onChange={e => set(key, e.target.value)}>{items.map(([value, name]) => <option value={value} key={value}>{name}</option>)}</select></label>;
  const colour = (key: string, label: string) => <label>{label}<input type="color" value={String(o[key] || '#ffffff')} onChange={e => set(key, e.target.value)} /></label>;
  const check = (key: string, label: string) => <label className="checkbox"><input type="checkbox" checked={o[key] !== false} onChange={e => set(key, e.target.checked)} />{label}</label>;
  const quality = () => <label>Quality <span>{String(o.quality)}%</span><input type="range" min={1} max={100} value={Number(o.quality)} onChange={e => set('quality', Number(e.target.value))} /></label>;
  return <fieldset className="settings"><legend>Make it yours</legend><div className="settings-grid">
    {tool.id === 'image-blur-pixelate' && <>
      {select('effect', 'Effect', [['blur', 'Blur'], ['pixelate', 'Pixelate']])}
      {o.effect === 'pixelate' ? number('strength', 'Block size (px)', 2, 200) : number('strength', 'Blur strength (px)', 1, 200)}
      {select('format', 'Save as', [['same', 'Same as original'], ['png', 'PNG'], ['jpg', 'JPG'], ['webp', 'WebP']])}
      {(o.format === 'jpg' || o.format === 'webp') && quality()}
      <p className="small">The marked areas are replaced in the saved picture, so the original pixels are not in the file. A light blur or small blocks can still let someone guess short text. Use a strong setting for anything sensitive.</p>
    </>}
    {tool.id === 'image-borders' && <>
      {number('borderWidth', 'Border width (px)', 0, 2000)}
      {colour('borderColor', 'Border colour')}
      {number('radius', 'Corner radius (px)', 0, 16384)}
      {check('transparentCorners', 'Keep cut corners transparent')}
      {o.transparentCorners === false && colour('bgColor', 'Corner and background colour')}
      <p className="small">The border is added around the picture, so the picture gets bigger by twice the border width and nothing is covered. Saved as PNG.</p>
    </>}
    {tool.id === 'image-collage' && <>
      {number('cols', 'Columns (0 = automatic)', 0, 50)}
      {select('fit', 'Fit each picture', [['cover', 'Fill the cell (crops the edges)'], ['contain', 'Show the whole picture']])}
      {number('cellWidth', 'Cell width (px)', 16, 8000)}
      {number('cellHeight', 'Cell height (px)', 16, 8000)}
      {number('gap', 'Gap between pictures (px)', 0, 1000)}
      {number('padding', 'Outer padding (px)', 0, 1000)}
      {colour('bgColor', 'Background colour')}
      {select('format', 'Save as', [['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP']])}
      {o.format !== 'png' && quality()}
      <p className="small">Pictures are placed left to right, top to bottom, in the order of the list above. Use the arrows on each file to reorder.</p>
    </>}
    {tool.id === 'image-sprite-sheet' && <>
      {number('cols', 'Columns (0 = automatic)', 0, 100)}
      {select('metadata', 'Frame data', [['json', 'JSON (TexturePacker)'], ['css', 'CSS classes'], ['none', 'None, image only']])}
      {number('gap', 'Gap between frames (px)', 0, 1000)}
      {number('padding', 'Outer padding (px)', 0, 1000)}
      <p className="small">Frames keep their size and are placed left to right, top to bottom, in the order of the list above. Every cell is as big as the largest frame, and smaller frames sit in the middle of their cell. The background stays transparent.</p>
    </>}
    {tool.id === 'image-palette' && <>
      {number('count', 'Number of colours', 1, 20)}
      {select('format', 'Save as', [['json', 'JSON with hex, RGB and share'], ['txt', 'Text list of hex codes'], ['css', 'CSS variables'], ['png', 'Swatch picture (PNG)']])}
      <p className="small">Colours are listed from most to least common. Very similar shades are counted as one colour. Transparent pixels are ignored.</p>
    </>}
    {tool.id === 'image-svg-rasterizer' && <>
      {select('sizeMode', 'Set the size by', [['width', 'Width'], ['height', 'Height'], ['scale', 'Scale']])}
      {o.sizeMode === 'scale' ? number('scale', 'Scale (1 = original size)', 0.1, 100, 0.1) : o.sizeMode === 'height' ? number('height', 'Height (px)', 1, 16384) : number('width', 'Width (px)', 1, 16384)}
      {select('format', 'Save as', [['png', 'PNG'], ['jpg', 'JPG'], ['webp', 'WebP']])}
      {o.format !== 'png' && quality()}
      {o.format !== 'jpg' && check('transparent', 'Keep the background transparent')}
      {(o.format === 'jpg' || o.transparent === false) && colour('bgColor', 'Background colour')}
      <p className="small">The other side follows the shape of the drawing. Vectors are drawn at the size you ask for, so the result stays sharp. Fonts that are not on this device and pictures linked from other sites are not loaded.</p>
    </>}
  </div></fieldset>;
}
