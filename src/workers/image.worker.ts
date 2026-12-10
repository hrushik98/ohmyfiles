import exifr from 'exifr';
import type { FileJob, OutputFile, WorkerRequest } from '../processing/types';
import { EFFECT_TOOLS, processEffect } from './image-effects';
self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
 const job = data.job; const started = performance.now(); const files: OutputFile[] = []; const failures: string[] = [];let processedInputBytes=0;
 try {
  if (!('OffscreenCanvas' in self)) throw new Error('CODEC_UNAVAILABLE: This browser needs OffscreenCanvas for private image processing. Try a current desktop browser.');
  if (EFFECT_TOOLS.has(job.toolId)) {
    files.push(...await processEffect(job, (progress, stage) => self.postMessage({ jobId: job.id, type: 'progress', value: { progress, stage } })));
    processedInputBytes = job.inputs.reduce((sum, file) => sum + file.size, 0);
  } else {
    for (let i = 0; i < job.inputs.length; i++) {
      const file = job.inputs[i];
      self.postMessage({ jobId: job.id, type: 'progress', value: { progress: i / job.inputs.length, stage: `Processing image ${i + 1} of ${job.inputs.length}` } });
      try { files.push(await processImage(file, job));processedInputBytes+=file.size; } catch (error) { failures.push(`${file.name}: ${error instanceof Error ? error.message : 'Could not decode image'}`); }
    }
  }

  if (!files.length) throw new Error('CORRUPTED_FILE: None of these images could be decoded. ' + failures.join(' '));
  self.postMessage({ jobId: job.id, type: 'result', result: { files, failures, inputBytes: processedInputBytes, outputBytes: files.reduce((n,f)=>n+f.blob.size,0), processingTimeMs: performance.now()-started, engineUsed: 'OffscreenCanvas' } });
 } catch (error) { self.postMessage({ jobId: job.id, type: 'error', error: error instanceof Error ? error.message : 'PROCESSING_FAILED' }); }
};
async function processImage(file: File, job: FileJob): Promise<OutputFile> {
 if (job.toolId === 'image-form-size') return formSize(file, job);
 if (job.toolId === 'image-exif') {
  const data = await exifr.parse(file, true).catch(() => null);
  if (!data) throw new Error('No EXIF or metadata found in this image.');
  const text = JSON.stringify(data, null, 2);
  return { name: file.name.replace(/\.[^.]+$/, '') + '-metadata.txt', blob: new Blob([text], { type: 'text/plain' }) };
 }

 const bitmap = await createImageBitmap(file); const o = job.options;
 try {
  if (bitmap.width * bitmap.height > 50_000_000) throw new Error('INSUFFICIENT_MEMORY: Image exceeds 50 megapixels.');
  let width = bitmap.width; let height = bitmap.height;
  

  if (job.toolId === 'image-resize' || (job.toolId === 'image-batch' && o.resizeMode && o.resizeMode !== 'none')) {
    if (o.resizeMode === 'percentage') { width = Math.round(width * Number(o.percent) / 100); height = Math.round(height * Number(o.percent) / 100); }
    else { width = Number(o.width) || width; height = o.aspect !== false ? Math.round(bitmap.height * width / bitmap.width) : Number(o.height) || height; }
  } else if ((job.toolId === 'image-compress' || job.toolId === 'image-batch') && Number(o.width) > 0 && width > Number(o.width)) { 
    height = Math.round(height * Number(o.width) / width); width = Number(o.width); 
  }

  if (width < 1 || height < 1 || width * height > 50_000_000 || width > 16384 || height > 16384) throw new Error('Choose dimensions from 1 to 16,384 pixels, up to 50 megapixels.');
  const canvas = new OffscreenCanvas(width, height); const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Canvas is unavailable.');
  const format = String(o.format || (file.type === 'image/png' ? 'png' : 'webp')); const mime = format === 'jpg' ? 'image/jpeg' : `image/${format}`;
  if (format === 'jpg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, width, height); }
  
  if (job.toolId === 'image-crop') {
    const angle = Number(o.rotate || 0);
    const rad = angle * Math.PI / 180;
    const flipH = o.flipH === true ? -1 : 1;
    
    // For now we just implement rotate and flip since full interactive crop needs UI
    // The interactive crop is handled via 'image-resize' or similar in earlier implementations if we used it.
    // If angle is 90 or 270, swap dimensions
    if (angle === 90 || angle === 270) {
      canvas.width = height;
      canvas.height = width;
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(rad);
      ctx.scale(flipH, 1);
      ctx.drawImage(bitmap, -width / 2, -height / 2, width, height);
    } else {
      ctx.translate(width / 2, height / 2);
      ctx.rotate(rad);
      ctx.scale(flipH, 1);
      ctx.drawImage(bitmap, -width / 2, -height / 2, width, height);
    }
  } else {

      ctx.drawImage(bitmap, 0, 0, width, height);

  }

  const blob = await canvas.convertToBlob({ type: mime, quality: Number(o.quality || 82) / 100 });
  if (blob.type !== mime) throw new Error('CODEC_UNAVAILABLE: This browser cannot encode ' + format + '. Choose PNG or JPG.');
  return { name: file.name.replace(/\.[^.]+$/, '') + '-' + job.toolId.replace('image-', '') + '.' + format, blob };
 } finally { bitmap.close(); }
}

const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;

/** Exact pixel size and a KB range for exam and government forms. Always JPEG on a white background. */
async function formSize(file: File, job: FileJob): Promise<OutputFile> {
  const o = job.options;
  const maxBytes = Math.round((Number(o.maxKb) || 0) * 1024);
  const minBytes = Math.round(Math.max(0, Number(o.minKb) || 0) * 1024);
  if (!maxBytes) throw new Error('Enter the largest file size the form accepts, in KB.');
  if (minBytes > maxBytes) throw new Error('The minimum size must be smaller than the maximum size.');
  const bitmap = await createImageBitmap(file);
  const reqW = Math.max(0, Math.round(Number(o.formWidth) || 0));
  const reqH = Math.max(0, Math.round(Number(o.formHeight) || 0));
  let w = bitmap.width, h = bitmap.height, sx = 0, sy = 0, sw = bitmap.width, sh = bitmap.height;
  if (reqW && reqH) {
    // Fill the exact frame and crop the overflow evenly, like a passport photo cutter.
    const scale = Math.max(reqW / bitmap.width, reqH / bitmap.height);
    sw = reqW / scale; sh = reqH / scale; sx = (bitmap.width - sw) / 2; sy = (bitmap.height - sh) / 2; w = reqW; h = reqH;
  } else if (reqW) { w = reqW; h = Math.max(1, Math.round(bitmap.height * reqW / bitmap.width)); }
  else if (reqH) { h = reqH; w = Math.max(1, Math.round(bitmap.width * reqH / bitmap.height)); }
  if (w * h > 50_000_000) { bitmap.close(); throw new Error('INSUFFICIENT_MEMORY: The output would exceed 50 megapixels.'); }
  const draw = (width: number, height: number) => {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, width, height);
    return canvas;
  };
  /** Highest JPEG quality between floor and 0.92 that fits, or null. */
  const fit = async (canvas: OffscreenCanvas, floor: number) => {
    const encode = (quality: number) => canvas.convertToBlob({ type: 'image/jpeg', quality });
    const top = await encode(0.92);
    if (top.size <= maxBytes) return top;
    let lo = floor, hi = 0.92, found: Blob | null = null;
    for (let i = 0; i < 9; i++) {
      const mid = (lo + hi) / 2;
      const blob = await encode(mid);
      if (blob.size <= maxBytes) { found = blob; lo = mid; } else hi = mid;
    }
    if (found) return found;
    const lowest = await encode(floor);
    return lowest.size <= maxBytes ? lowest : null;
  };
  let canvas = draw(w, h);
  let best: Blob | null;
  try {
    if (reqW || reqH) {
      // Fixed dimensions: only quality can change.
      best = await fit(canvas, 0.05);
      if (!best) {
        const lowest = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.05 });
        throw new Error(`At ${w}×${h} pixels this image is still ${kb(lowest.size)} at the lowest quality. Use smaller dimensions to get under ${kb(maxBytes)}.`);
      }
    } else {
      // Free dimensions: a smaller photo at decent quality looks far better than a blocky full-size one.
      best = await fit(canvas, 0.5);
      for (let attempt = 0; !best && attempt < 10; attempt++) {
        const probe = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.6 });
        const scale = Math.min(0.9, Math.sqrt(maxBytes / probe.size) * 0.95);
        const nextW = Math.max(1, Math.round(w * scale)), nextH = Math.max(1, Math.round(h * scale));
        if (Math.max(nextW, nextH) < 48) break;
        w = nextW; h = nextH; canvas = draw(w, h);
        best = await fit(canvas, attempt >= 6 ? 0.05 : 0.5);
      }
      if (!best) throw new Error(`This image cannot get under ${kb(maxBytes)} at a usable size. Try a larger limit.`);
    }
  } finally {
    bitmap.close();
  }
  if (best.size < minBytes) {
    const highest = await canvas.convertToBlob({ type: 'image/jpeg', quality: 1 });
    if (highest.size <= maxBytes && highest.size > best.size) best = highest;
  }
  if (best.size < minBytes) best = await padJpeg(best, Math.min(maxBytes, minBytes + 1024));
  const base = file.name.replace(/\.[^.]+$/, '');
  return { name: `${base}-${w}x${h}.jpg`, blob: best };
}

/** Grows a JPEG to a target size with comment segments. Image data is untouched and every viewer ignores comments. */
async function padJpeg(jpeg: Blob, target: number): Promise<Blob> {
  const bytes = new Uint8Array(await jpeg.arrayBuffer());
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return jpeg;
  const segments: Uint8Array<ArrayBuffer>[] = [];
  let missing = target - bytes.length;
  const label = new TextEncoder().encode('OhMyFiles size padding ');
  while (missing > 0) {
    const dataLength = Math.min(65533, Math.max(1, missing - 4));
    const segment = new Uint8Array(4 + dataLength).fill(0x20);
    segment[0] = 0xff; segment[1] = 0xfe; segment[2] = (dataLength + 2) >> 8; segment[3] = (dataLength + 2) & 0xff;
    segment.set(label.subarray(0, Math.min(label.length, dataLength)), 4);
    segments.push(segment);
    missing -= segment.length;
  }
  return new Blob([bytes.subarray(0, 2), ...segments, bytes.subarray(2)], { type: 'image/jpeg' });
}
