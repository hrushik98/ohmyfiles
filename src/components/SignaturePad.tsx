import { useEffect, useRef, useState, type PointerEvent } from 'react';

const WIDTH = 900;
const HEIGHT = 300;

/** Any image the browser can read, as a PNG data URL with its EXIF orientation applied and its longest side capped. */
export async function imageFileToPng(file: File, maxSide = 2400): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/png');
}

/** The drawn part of the pad as a PNG, cropped to the ink with a little padding. Empty when nothing is drawn. */
function trimmedPng(canvas: HTMLCanvasElement): string {
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
  let left = canvas.width, top = canvas.height, right = -1, bottom = -1;
  for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
    if (data[(y * canvas.width + x) * 4 + 3] < 8) continue;
    if (x < left) left = x;
    if (x > right) right = x;
    if (y < top) top = y;
    if (y > bottom) bottom = y;
  }
  if (right < 0) return '';
  const pad = 6;
  left = Math.max(0, left - pad); top = Math.max(0, top - pad);
  right = Math.min(canvas.width - 1, right + pad); bottom = Math.min(canvas.height - 1, bottom + pad);
  const out = document.createElement('canvas');
  out.width = right - left + 1;
  out.height = bottom - top + 1;
  out.getContext('2d')!.drawImage(canvas, left, top, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL('image/png');
}

function drawContained(canvas: HTMLCanvasElement, image: CanvasImageSource & { width: number; height: number }) {
  const ctx = canvas.getContext('2d')!;
  const scale = Math.min(canvas.width / image.width, canvas.height / image.height, 1);
  const width = image.width * scale, height = image.height * scale;
  ctx.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
}

/** Draw a signature with a finger, pen or mouse, or upload a picture of one. Reports a trimmed PNG data URL. */
export function SignaturePad({ value, onChange }: { value: string; onChange: (dataUrl: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [error, setError] = useState('');

  // Shows the current signature again when the settings are shown after a run.
  useEffect(() => {
    if (!value || !canvas.current) return;
    const image = new Image();
    image.onload = () => { if (canvas.current) drawContained(canvas.current, image); };
    image.src = value;
  }, []);

  const point = (event: PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * WIDTH / rect.width, y: (event.clientY - rect.top) * HEIGHT / rect.height };
  };
  const stroke = (to: { x: number; y: number }) => {
    const ctx = canvas.current!.getContext('2d')!;
    const from = last.current ?? to;
    ctx.strokeStyle = '#14275e';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x + (from === to ? 0.01 : 0), to.y);
    ctx.stroke();
    last.current = to;
  };
  const finish = () => { if (!last.current) return; last.current = null; onChange(trimmedPng(canvas.current!)); };
  const clear = () => { canvas.current!.getContext('2d')!.clearRect(0, 0, WIDTH, HEIGHT); setError(''); onChange(''); };
  const upload = async (file: File) => {
    setError('');
    try {
      const url = await imageFileToPng(file, 1800);
      const image = new Image();
      await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('unreadable')); image.src = url; });
      canvas.current!.getContext('2d')!.clearRect(0, 0, WIDTH, HEIGHT);
      drawContained(canvas.current!, image);
      onChange(trimmedPng(canvas.current!));
    } catch { setError(`${file.name} could not be read as an image. Try a PNG or JPG.`); }
  };

  return <div className="signature-pad span-2">
    <span className="signature-label">Signature</span>
    <canvas ref={canvas} width={WIDTH} height={HEIGHT} role="img" aria-label="Signature drawing area"
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); last.current = null; stroke(point(e)); }}
      onPointerMove={e => { if (last.current) stroke(point(e)); }}
      onPointerUp={finish} onPointerCancel={finish}/>
    <div className="signature-actions">
      <span className="small">{value ? 'Signature ready.' : 'Sign above with your finger, pen or mouse.'}</span>
      <span className="signature-buttons">
        <label className="text-button">Upload an image<input className="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { const file = e.target.files?.[0]; if (file) void upload(file); e.target.value = ''; }}/></label>
        <button type="button" className="text-button" onClick={clear}>Clear</button>
      </span>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
  </div>;
}
