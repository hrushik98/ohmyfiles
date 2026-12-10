import { AppError, normalizeError, ERROR_CODES } from './errors';
import type { FileJob, ProcessingEngine, ProcessingResult, Progress, WorkerResponse } from './types';
import { cleanupJob, checkStorage } from '../storage/jobs';
import { rasterizeSvg } from './svg-raster';
class WorkerEngine implements ProcessingEngine {
 private active = new Map<string, { worker: Worker; reject: (reason: Error) => void }>();
 async supports() { return typeof Worker !== 'undefined'; }
 async process(job: FileJob, onProgress: (value: Progress) => void): Promise<ProcessingResult> {
  await checkStorage(job.inputs.reduce((sum, f) => sum + f.size, 0));
  if (job.toolId === 'image-svg-rasterizer') return rasterizeSvg(job, onProgress);
  const isDoc = job.toolId.startsWith('docx-') || job.toolId.startsWith('doc-') || job.toolId.startsWith('sheet-') || job.toolId.startsWith('xlsx-') || job.toolId.startsWith('csv-') || job.toolId.startsWith('archive-') || job.toolId.startsWith('text-') || job.toolId.startsWith('hash-') || job.toolId.startsWith('hex-') || job.toolId.startsWith('base64-') || job.toolId.startsWith('mime-') || job.toolId.startsWith('ai-');
  const worker = job.toolId.startsWith('pdf-') ? new Worker(new URL('../workers/pdf.worker.ts', import.meta.url), { type: 'module' }) : job.toolId === 'image-remove-background' ? new Worker(new URL('../workers/imgly.worker.ts', import.meta.url), { type: 'module' }) : job.toolId === 'audio-transcribe' ? new Worker(new URL('../workers/whisper.worker.ts', import.meta.url), { type: 'module' }) : job.toolId.startsWith('image-') || job.toolId === 'custom-recipe' ? new Worker(new URL('../workers/image.worker.ts', import.meta.url), { type: 'module' }) : job.toolId.startsWith('ai-') ? new Worker(new URL('../workers/ai-local.worker.ts', import.meta.url), { type: 'module' }) : isDoc ? new Worker(new URL('../workers/doc.worker.ts', import.meta.url), { type: 'module' }) : new Worker(new URL('../workers/media.worker.ts', import.meta.url), { type: 'module' });
  return new Promise((resolve, reject) => {
   this.active.set(job.id, { worker, reject });
   const dispose = () => { worker.terminate(); this.active.delete(job.id); };
   worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => { if (data.jobId !== job.id) return; if (data.type === 'progress') onProgress(data.value); else if (data.type === 'result') { dispose(); resolve(data.result); } else { dispose(); void cleanupJob(job.id); reject(normalizeError(data.error)); } };
   worker.onerror = () => { dispose(); void cleanupJob(job.id); reject(new AppError(ERROR_CODES.PROCESSING_FAILED, 'The processing worker stopped unexpectedly. The file may be too large for this device.')); };
   worker.postMessage({ job });
  });
 }
 async cancel(id: string) { const active = this.active.get(id); if (active) { active.worker.terminate(); active.reject(new AppError(ERROR_CODES.CANCELLED, 'Processing cancelled.')); this.active.delete(id); } await cleanupJob(id); }
}

class LockedWorkerEngine extends WorkerEngine {
  async process(job: FileJob, onProgress: (value: Progress) => void): Promise<ProcessingResult> {
    if (navigator.locks) {
      return new Promise((resolve, reject) => {
        navigator.locks.request('job-' + job.id, async (_lock) => {
          try {
            const result = await super.process(job, onProgress);
            resolve(result);
          } catch (e) {
            reject(e);
          }
        });
      });
    }
    return super.process(job, onProgress);
  }
}
export const engine: ProcessingEngine = new LockedWorkerEngine();

