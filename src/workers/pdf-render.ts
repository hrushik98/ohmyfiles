// PDF.js rendering helpers shared by the PDF worker's tools.
import type { RenderablePage } from '../processing/pdf-fit';

/** Lets PDF.js create canvases inside a worker, where there is no document. */
export class WorkerCanvasFactory {
  create(width: number, height: number) { const canvas = new OffscreenCanvas(width, height); return { canvas, context: canvas.getContext('2d')! }; }
  reset(item: { canvas: OffscreenCanvas }, width: number, height: number) { item.canvas.width = width; item.canvas.height = height; }
  destroy(item: { canvas: OffscreenCanvas | null; context: OffscreenCanvasRenderingContext2D | null }) { if (item.canvas) { item.canvas.width = 0; item.canvas.height = 0; } item.canvas = null; item.context = null; }
}

export interface PdfRenderer { numPages: number; getPage(n: number): Promise<RenderablePage>; destroy(): Promise<void>; }

/** Opens a PDF with PDF.js, loaded on first use so tools that never render stay light. */
export async function openRenderer(data: Uint8Array): Promise<PdfRenderer> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const handler = await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
  (globalThis as unknown as { pdfjsWorker: unknown }).pdfjsWorker = handler;
  const task = pdfjs.getDocument({ data: data.slice(), useWorkerFetch: true, useSystemFonts: false, disableFontFace: true, CanvasFactory: WorkerCanvasFactory as never, cMapUrl: '/engines/pdf/cmaps/', cMapPacked: true, standardFontDataUrl: '/engines/pdf/standard_fonts/', wasmUrl: '/engines/pdf/wasm/', verbosity: pdfjs.VerbosityLevel.ERRORS });
  const pdf = await task.promise;
  return { numPages: pdf.numPages, getPage: (n: number) => pdf.getPage(n) as unknown as Promise<RenderablePage>, destroy: () => task.destroy() };
}
