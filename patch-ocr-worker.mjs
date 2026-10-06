import fs from 'fs';

let content = fs.readFileSync('src/workers/pdf.worker.ts', 'utf8');

const ocrLogic = `
  else if (job.toolId === 'pdf-ocr') {
    progress(null, 'Loading OCR and PDF renderers');
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const handler = await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
    (globalThis as unknown as {pdfjsWorker:unknown}).pdfjsWorker = handler;
    const { createWorker } = await import('tesseract.js');
    const tesseract = await createWorker('eng', 1, {
      workerPath: '/engines/tesseract/worker.min.js',
      corePath: '/engines/tesseract',
      langPath: '/engines/tesseract'
    });
    
    try {
      const task = pdfjs.getDocument({
        data: new Uint8Array(await job.inputs[0].arrayBuffer()),
        useWorkerFetch: true, useSystemFonts: false, disableFontFace: true,
        CanvasFactory: WorkerCanvasFactory as never,
        cMapUrl: '/engines/pdf/cmaps/', cMapPacked: true,
        standardFontDataUrl: '/engines/pdf/standard_fonts/',
        wasmUrl: '/engines/pdf/wasm/'
      });
      const pdf = await task.promise;
      const dpi = 150;
      if (!job.options.preview && pdf.numPages > 50) throw new Error('OCR is limited to 50 pages per job in this version.');
      
      const merged = await PDFDocument.create();
      
      for (let n = 1; n <= (job.options.preview ? 1 : pdf.numPages); n++) {
        progress((n - 1) / pdf.numPages, \`Rendering and recognizing page \${n} of \${pdf.numPages}\`);
        const page = await pdf.getPage(n);
        const viewport = page.getViewport({ scale: dpi / 72 });
        if (viewport.width * viewport.height > 32_000_000) throw new Error('INSUFFICIENT_MEMORY: Choose a lower DPI.');
        const canvas = new OffscreenCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
        const context = canvas.getContext('2d')!;
        await page.render({ canvas: canvas as unknown as HTMLCanvasElement, canvasContext: context as unknown as CanvasRenderingContext2D, viewport }).promise;
        const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
        page.cleanup();
        
        const { data } = await tesseract.recognize(blob, { pdfTitle: base }, { pdf: true });
        // data.pdf is an Array of bytes representing the PDF
        const pageDoc = await PDFDocument.load(new Uint8Array(data.pdf));
        const copied = await merged.copyPages(pageDoc, [0]);
        merged.addPage(copied[0]);
      }
      
      files.push({
        name: \`\${base}-searchable.pdf\`,
        blob: new Blob([new Uint8Array(await merged.save())], { type: 'application/pdf' })
      });
      
      self.postMessage({
        type: 'result',
        jobId: job.id,
        result: {
          files,
          inputBytes: job.inputs[0].size,
          outputBytes: files[0].blob.size,
          processingTimeMs: performance.now() - started,
          engineUsed: 'Tesseract & PDF.js'
        }
      });
      return;
    } finally {
      await tesseract.terminate();
    }
  }
`;

content = content.replace(/else if\(job\.toolId==='pdf-to-jpg'\) \{/, ocrLogic + '\n  else if(job.toolId===' + "'pdf-to-jpg') {");

fs.writeFileSync('src/workers/pdf.worker.ts', content);
console.log('Patched OCR worker');
