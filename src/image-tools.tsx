// Controls that need to see the selected image: the crop area editor and the resize size note.
import React, { useEffect, useRef, useState } from 'react';
import './image-tools.css';

type Options = Record<string, string | number | boolean>;
type Setter = (key: string, value: string | number | boolean) => void;
interface Area { x: number; y: number; width: number; height: number; }

/** Width divided by height for values such as "16:9", or 0 when the shape is free. */
export function aspectRatio(value: unknown): number {
  const match = /^(\d+):(\d+)$/.exec(String(value ?? ''));
  return match && Number(match[1]) > 0 && Number(match[2]) > 0 ? Number(match[1]) / Number(match[2]) : 0;
}

/** The largest centred area of the given shape inside an image. A ratio of 0 means the whole image. */
export function largestArea(imageWidth: number, imageHeight: number, ratio: number): Area {
  let width = imageWidth, height = imageHeight;
  if (ratio > 0) { if (imageWidth / imageHeight > ratio) width = Math.max(1, Math.round(imageHeight * ratio)); else height = Math.max(1, Math.round(imageWidth / ratio)); }
  return { x: Math.floor((imageWidth - width) / 2), y: Math.floor((imageHeight - height) / 2), width, height };
}

/** Reads the pixel size of an image file the way the browser displays it (EXIF rotation applied). */
function useImageSize(file: File | undefined) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    setSize(null);
    if (!file) return;
    let active = true;
    void createImageBitmap(file).then(bitmap => { if (active) setSize({ width: bitmap.width, height: bitmap.height }); bitmap.close(); }).catch(() => undefined);
    return () => { active = false; };
  }, [file]);
  return size;
}

/** Drag the box or its corners, or type exact pixels. Writes cropX, cropY, cropWidth and cropHeight. */
export function ImageCropper({ file, options, set }: { file: File; options: Options; set: Setter }) {
  const [url, setUrl] = useState('');
  const size = useImageSize(file);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: 'move' | 'nw' | 'ne' | 'sw' | 'se'; startX: number; startY: number; grabX: number; grabY: number; area: Area } | null>(null);
  const ratio = aspectRatio(options.cropAspect);
  useEffect(() => { const local = URL.createObjectURL(file); setUrl(local); return () => URL.revokeObjectURL(local); }, [file]);
  const apply = (area: Area) => { set('cropX', area.x); set('cropY', area.y); set('cropWidth', area.width); set('cropHeight', area.height); };
  // A new image or a new shape starts from the largest centred area.
  useEffect(() => { if (size) apply(largestArea(size.width, size.height, ratio)); }, [size, ratio]);
  if (!size) return <div className="image-cropper"><h3>Choose what to keep.</h3><p>Reading your image…</p></div>;
  const whole = { x: 0, y: 0, width: size.width, height: size.height };
  const area: Area = Number(options.cropWidth) > 0 && Number(options.cropHeight) > 0 ? { x: Number(options.cropX) || 0, y: Number(options.cropY) || 0, width: Number(options.cropWidth), height: Number(options.cropHeight) } : whole;
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  const begin = (mode: 'move' | 'nw' | 'ne' | 'sw' | 'se') => (event: React.PointerEvent<HTMLElement>) => {
    event.preventDefault(); event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    // Remember where inside the corner handle it was grabbed, so the corner does not jump to the pointer.
    const box = stage.current?.getBoundingClientRect();
    const scale = box && box.width ? size.width / box.width : 1;
    const cornerX = (box?.left ?? 0) + (mode === 'ne' || mode === 'se' ? area.x + area.width : area.x) / scale;
    const cornerY = (box?.top ?? 0) + (mode === 'sw' || mode === 'se' ? area.y + area.height : area.y) / scale;
    drag.current = { mode, startX: event.clientX, startY: event.clientY, grabX: cornerX - event.clientX, grabY: cornerY - event.clientY, area };
  };
  const move = (event: React.PointerEvent<HTMLElement>) => {
    const current = drag.current; const box = stage.current?.getBoundingClientRect();
    if (!current || !box || !box.width) return;
    const scale = size.width / box.width;
    if (current.mode === 'move') {
      const x = clamp(Math.round(current.area.x + (event.clientX - current.startX) * scale), 0, size.width - current.area.width);
      const y = clamp(Math.round(current.area.y + (event.clientY - current.startY) * scale), 0, size.height - current.area.height);
      apply({ ...current.area, x, y });
      return;
    }
    // The corner opposite the dragged one stays where it is.
    const anchorX = current.mode === 'nw' || current.mode === 'sw' ? current.area.x + current.area.width : current.area.x;
    const anchorY = current.mode === 'nw' || current.mode === 'ne' ? current.area.y + current.area.height : current.area.y;
    const pointerX = clamp(Math.round((event.clientX + current.grabX - box.left) * scale), 0, size.width);
    const pointerY = clamp(Math.round((event.clientY + current.grabY - box.top) * scale), 0, size.height);
    let width = Math.max(1, Math.abs(pointerX - anchorX)), height = Math.max(1, Math.abs(pointerY - anchorY));
    if (ratio > 0) { if (width / height > ratio) width = Math.max(1, Math.round(height * ratio)); else height = Math.max(1, Math.round(width / ratio)); }
    apply({ x: pointerX < anchorX ? anchorX - width : anchorX, y: pointerY < anchorY ? anchorY - height : anchorY, width, height });
  };
  const end = () => { drag.current = null; };
  const edit = (key: 'x' | 'y' | 'width' | 'height', raw: number) => {
    const value = Math.round(Number.isFinite(raw) ? raw : 0);
    const next = { ...area };
    if (key === 'x') next.x = clamp(value, 0, size.width - 1);
    if (key === 'y') next.y = clamp(value, 0, size.height - 1);
    if (key === 'width') { next.width = clamp(value, 1, size.width); if (ratio > 0) next.height = Math.max(1, Math.round(next.width / ratio)); }
    if (key === 'height') { next.height = clamp(value, 1, size.height); if (ratio > 0) next.width = Math.max(1, Math.round(next.height * ratio)); }
    // Keep the shape when the area would leave the image, then keep it inside.
    if (ratio > 0 && (next.width > size.width || next.height > size.height)) { const fitted = largestArea(size.width, size.height, ratio); next.width = fitted.width; next.height = fitted.height; }
    next.width = Math.min(next.width, size.width - next.x) || 1; next.height = Math.min(next.height, size.height - next.y) || 1;
    if (ratio > 0) { if (next.width / next.height > ratio) next.width = Math.max(1, Math.round(next.height * ratio)); else next.height = Math.max(1, Math.round(next.width / ratio)); }
    apply(next);
  };
  const turned = String(options.rotate) === '90' || String(options.rotate) === '270';
  const percent = (value: number, total: number) => `${value / total * 100}%`;
  const field = (key: 'x' | 'y' | 'width' | 'height', label: string, min: number, max: number) => <label>{label}<input type="number" min={min} max={max} value={area[key]} onChange={e => edit(key, Number(e.target.value))} /></label>;
  return <div className="image-cropper">
    <h3>Choose what to keep.</h3>
    <p>Drag the box to move it and drag a corner to resize it, or type exact pixels below.</p>
    <div className="crop-stage" ref={stage}>
      <img src={url} alt="Image to crop" draggable={false} />
      <div className="crop-area" data-testid="crop-area" style={{ left: percent(area.x, size.width), top: percent(area.y, size.height), width: percent(area.width, size.width), height: percent(area.height, size.height) }} onPointerDown={begin('move')} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
        {(['nw', 'ne', 'sw', 'se'] as const).map(corner => <span key={corner} className={'crop-handle ' + corner} data-testid={'crop-handle-' + corner} onPointerDown={begin(corner)} onPointerMove={move} onPointerUp={end} onPointerCancel={end} />)}
      </div>
    </div>
    <div className="crop-fields">
      {field('x', 'Left (px)', 0, size.width - 1)}
      {field('y', 'Top (px)', 0, size.height - 1)}
      {field('width', 'Crop width (px)', 1, size.width)}
      {field('height', 'Crop height (px)', 1, size.height)}
    </div>
    <p className="crop-summary" data-testid="crop-summary">Original {size.width} × {size.height} px. Result {turned ? area.height : area.width} × {turned ? area.width : area.height} px.</p>
  </div>;
}

/** Resize Image: starts the pixel fields at the image's own size and shows what will come out. */
export function ResizeSizeNote({ file, options, set }: { file: File; options: Options; set: Setter }) {
  const size = useImageSize(file);
  // The fields start at the picture's own size. Measuring takes a moment, so a number typed in the meantime is kept.
  const latest = useRef(options); latest.current = options;
  const before = useRef({ width: options.width, height: options.height });
  useEffect(() => { before.current = { width: latest.current.width, height: latest.current.height }; }, [file]);
  useEffect(() => {
    if (!size) return;
    if (latest.current.width === before.current.width) set('width', size.width);
    if (latest.current.height === before.current.height) set('height', size.height);
  }, [size]);
  if (!size) return null;
  let width = size.width, height = size.height;
  if (options.resizeMode === 'percentage') { width = Math.round(width * Number(options.percent) / 100); height = Math.round(height * Number(options.percent) / 100); }
  else { width = Number(options.width) || width; height = options.aspect !== false ? Math.round(size.height * width / size.width) : Number(options.height) || height; }
  return <p className="image-size-note" data-testid="resize-note">Original {size.width} × {size.height} px. Result {width} × {height} px.</p>;
}
