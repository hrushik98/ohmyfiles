import { removeBackground } from '@imgly/background-removal';
import type { Config } from '@imgly/background-removal';

self.onmessage = async (e: MessageEvent) => {
  const started = performance.now();
  const job = e.data?.job;
  if (!job || !job.inputs || job.inputs.length === 0) return;
  const jobId: string = job.id;
  const options = job.options ?? {};
  const file = job.inputs[0];
  const say = (progress: number | null, stage: string) => self.postMessage({ type: 'progress', jobId, value: { progress, stage } });
  try {
    const config: Config = {
      publicPath: new URL('/engines/imgly/', self.location.origin).href,
      progress: (_key, current, total) => {
        say(total ? current / total : null, `Downloading background model (${Math.round((total || 0) / 1024 / 1024)}MB, cached for offline use)`);
      }
    };

    say(null, 'Removing background locally (result is an estimate, not a perfect cutout)');
    const cutout: Blob = await removeBackground(file, config);

    const background = String(options.background ?? 'transparent');
    const feather = Math.min(4, Math.max(0, Number(options.feather ?? 0) || 0));
    let outBlob = cutout;
    let suffix = '-nobg.png';
    if (background !== 'transparent') {
      say(null, 'Compositing foreground over chosen background');
      outBlob = await compositeOver(cutout, background, feather);
      suffix = '-foreground.png';
    } else if (feather > 0) {
      say(null, 'Softening edges');
      outBlob = await compositeOver(cutout, 'transparent', feather);
    }

    self.postMessage({
      type: 'result',
      jobId,
      result: {
        files: [{ name: file.name.replace(/\.[^.]+$/, '') + suffix, blob: outBlob }],
        inputBytes: file.size,
        outputBytes: outBlob.size,
        processingTimeMs: performance.now() - started,
        engineUsed: 'imgly background-removal (local ONNX; edges are estimated)',
      }
    });
  } catch (error: any) {
    self.postMessage({ type: 'error', jobId, error: error?.message || 'Background removal failed' });
  }
};

async function compositeOver(cutout: Blob, background: string, feather: number): Promise<Blob> {
  const bmp = await createImageBitmap(cutout);
  const canvas = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) return cutout;
  if (background !== 'transparent') {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, bmp.width, bmp.height);
  }
  if (feather > 0) {
    // Genuine but bounded edge refinement: slight alpha feather via blurred mask redraw.
    const mask = new OffscreenCanvas(bmp.width, bmp.height);
    const mctx = mask.getContext('2d');
    if (mctx) {
      mctx.filter = `blur(${feather}px)`;
      mctx.drawImage(bmp, 0, 0);
      ctx.drawImage(mask, 0, 0);
      bmp.close();
      return canvas.convertToBlob({ type: 'image/png' });
    }
  }
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  return canvas.convertToBlob({ type: 'image/png' });
}
