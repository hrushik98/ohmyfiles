// Background removal with the ISNet salient-object model, run locally through onnxruntime-web.
// The model file is assembled at build time by scripts/prepare-engines.mjs and served from this origin.
// onnxruntime-web is used directly, not through @imgly/background-removal: that wrapper loads its runtime
// from blob: URLs, which the site's Content-Security-Policy (script-src 'self') rightly refuses.
import { canvasToPng } from './image-png';

const ENGINE_PATH = '/engines/imgly/';
const MODEL_URL = ENGINE_PATH + 'isnet-fp16.onnx';
/** The model takes a fixed 1024x1024 input and returns a 1024x1024 foreground mask. */
const MODEL_SIZE = 1024;
const BACKGROUNDS: Record<string, string> = { white: '#ffffff', black: '#000000', green: '#00b140' };
/** JPG has no transparency, so it is only written when the subject sits on a solid background. */
const JPG_QUALITY = 0.92;

/** The part of the onnxruntime-web API used here. The package's own types do not resolve through its "exports" map. */
interface OrtSession { inputNames: readonly string[]; outputNames: readonly string[]; run(feeds: Record<string, unknown>): Promise<Record<string, { data: unknown }>>; release(): Promise<void>; }
interface OrtModule { env: { wasm: { wasmPaths?: string } }; InferenceSession: { create(model: Uint8Array, options: Record<string, unknown>): Promise<OrtSession> }; Tensor: new (type: 'float32', data: Float32Array, dims: number[]) => unknown; }

self.onmessage = async (e: MessageEvent) => {
  const started = performance.now();
  const job = e.data?.job;
  if (!job || !job.inputs || job.inputs.length === 0) return;
  const jobId: string = job.id;
  const options = job.options ?? {};
  const file: File = job.inputs[0];
  const say = (progress: number | null, stage: string) => self.postMessage({ type: 'progress', jobId, value: { progress, stage } });
  try {
    say(null, 'Reading image');
    const bitmap = await createImageBitmap(file).catch(() => { throw new Error('CORRUPTED_FILE: This image could not be decoded. It may be damaged or in a format this browser cannot read.'); });
    try {
      if (bitmap.width * bitmap.height > 50_000_000) throw new Error('INSUFFICIENT_MEMORY: Image exceeds 50 megapixels.');
      const model = await loadModel(say);
      say(null, 'Finding the subject (this can take a while on a slow device)');
      const mask = await predictMask(bitmap, model);
      say(null, 'Cutting out the subject');
      const background = String(options.background ?? 'transparent');
      const feather = Math.min(4, Math.max(0, Number(options.feather ?? 0) || 0));
      const jpg = background in BACKGROUNDS && options.saveAs === 'jpg';
      const outBlob = await cutOut(bitmap, mask, BACKGROUNDS[background], feather, jpg);
      const suffix = background in BACKGROUNDS ? (jpg ? '-foreground.jpg' : '-foreground.png') : '-nobg.png';
      self.postMessage({
        type: 'result',
        jobId,
        result: {
          files: [{ name: file.name.replace(/\.[^.]+$/, '') + suffix, blob: outBlob }],
          inputBytes: file.size,
          outputBytes: outBlob.size,
          processingTimeMs: performance.now() - started,
          engineUsed: 'ISNet on onnxruntime-web (local; edges are estimated)',
        }
      });
    } finally { bitmap.close(); }
  } catch (error: any) {
    self.postMessage({ type: 'error', jobId, error: error?.message || 'Background removal failed' });
  }
};

/** Returns the model bytes from the offline cache, or downloads them once and keeps them there. */
async function loadModel(say: (progress: number | null, stage: string) => void): Promise<Uint8Array> {
  const cached = 'caches' in self ? await caches.match(MODEL_URL).catch(() => undefined) : undefined;
  if (cached) return new Uint8Array(await cached.arrayBuffer());
  const unavailable = 'The background removal model could not be downloaded. Connect to the internet once, or download the Background Removal Model pack from Offline status.';
  const response = await fetch(MODEL_URL).catch(() => { throw new Error(unavailable); });
  if (!response.ok || !response.body) throw new Error(unavailable);
  const total = Number(response.headers.get('content-length')) || 0;
  const megabytes = total ? `${Math.round(total / 1024 / 1024)} MB, ` : '';
  const chunks: Uint8Array[] = [];
  let received = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    say(total ? Math.min(1, received / total) : null, `Downloading background model (${megabytes}kept on this device for offline use)`);
  }
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  if (total && received !== total) throw new Error(unavailable);
  // Keep the model and the rest of the Background Removal pack in the cache the Offline status panel fills,
  // so the next run needs no network and the panel shows the pack as ready.
  try {
    const pack = await (await fetch('/offline-pack.json')).json();
    const cache = await caches.open(String(pack.cacheName));
    await cache.put(MODEL_URL, new Response(bytes.slice(), { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(bytes.length) } }));
    for (const asset of (pack.groups?.background_removal?.assets ?? []) as string[]) if (asset !== MODEL_URL && !(await caches.match(asset))) await cache.add(asset);
  } catch { /* No offline manifest (development server) or no storage: the model still works for this run. */ }
  return bytes;
}

/** Runs the model and returns a MODEL_SIZE x MODEL_SIZE mask with values from 0 (background) to 1 (subject). */
async function predictMask(bitmap: ImageBitmap, model: Uint8Array): Promise<Float32Array> {
  const ort: OrtModule = await import('onnxruntime-web/wasm');
  ort.env.wasm.wasmPaths = ENGINE_PATH;
  const area = MODEL_SIZE * MODEL_SIZE;
  const canvas = new OffscreenCanvas(MODEL_SIZE, MODEL_SIZE);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas is unavailable.');
  // Transparent input pixels are judged on white, the way the picture is normally seen.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, MODEL_SIZE, MODEL_SIZE);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, MODEL_SIZE, MODEL_SIZE);
  const pixels = ctx.getImageData(0, 0, MODEL_SIZE, MODEL_SIZE).data;
  // The model expects planar RGB, each value as (v - 128) / 256.
  const input = new Float32Array(3 * area);
  for (let i = 0; i < area; i++) {
    input[i] = (pixels[i * 4] - 128) / 256;
    input[area + i] = (pixels[i * 4 + 1] - 128) / 256;
    input[2 * area + i] = (pixels[i * 4 + 2] - 128) / 256;
  }
  const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }).catch((error: unknown) => { throw new Error('The background removal engine could not start on this device. ' + (error instanceof Error ? error.message : '')); });
  try {
    const outputs = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, MODEL_SIZE, MODEL_SIZE]) });
    const mask = outputs[session.outputNames[0]].data;
    if (!(mask instanceof Float32Array) || mask.length !== area) throw new Error('The background removal model returned an unexpected result.');
    return mask;
  } finally { await session.release().catch(() => undefined); }
}

/** Applies the mask to the full-size image. With a background colour the subject is flattened onto it and the result is fully opaque. */
async function cutOut(bitmap: ImageBitmap, mask: Float32Array, background: string | undefined, feather: number, jpg: boolean): Promise<Blob> {
  const { width, height } = bitmap;
  const small = new OffscreenCanvas(MODEL_SIZE, MODEL_SIZE);
  const smallCtx = small.getContext('2d');
  const scaled = new OffscreenCanvas(width, height);
  const scaledCtx = scaled.getContext('2d');
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d');
  if (!smallCtx || !scaledCtx || !ctx) throw new Error('Canvas is unavailable.');
  const alpha = smallCtx.createImageData(MODEL_SIZE, MODEL_SIZE);
  for (let i = 0; i < mask.length; i++) alpha.data[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, mask[i])) * 255);
  smallCtx.putImageData(alpha, 0, 0);
  scaledCtx.imageSmoothingQuality = 'high';
  if (feather > 0) scaledCtx.filter = `blur(${feather}px)`;
  scaledCtx.drawImage(small, 0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(scaled, 0, 0);
  if (background) {
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
  }
  // On a solid background every pixel is opaque, and the PNG encoder then stores no alpha channel at all.
  return jpg ? canvas.convertToBlob({ type: 'image/jpeg', quality: JPG_QUALITY }) : canvasToPng(canvas);
}
