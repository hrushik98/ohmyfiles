import fs from 'fs';

let content = fs.readFileSync('src/workers/pdf.worker.ts', 'utf8');

const replacement = `
      const isPdf = job.inputs[0].type === 'application/pdf' || job.inputs[0].name.toLowerCase().endsWith('.pdf');
      const merged = await PDFDocument.create();
      
      if (isPdf) {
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
          const pageDoc = await PDFDocument.load(new Uint8Array(data.pdf!));
          const copied = await merged.copyPages(pageDoc, [0]);
          merged.addPage(copied[0]);
        }
      } else {
        progress(0, \`Recognizing image\`);
        const { data } = await tesseract.recognize(job.inputs[0], { pdfTitle: base }, { pdf: true });
        const pageDoc = await PDFDocument.load(new Uint8Array(data.pdf!));
        const copied = await merged.copyPages(pageDoc, [0]);
        merged.addPage(copied[0]);
      }
`;

const oldStart = `const task = pdfjs.getDocument({`;
const oldEnd = `merged.addPage(copied[0]);\n      }`;

const startIndex = content.indexOf(oldStart);
const endIndex = content.indexOf(oldEnd) + oldEnd.length;

if (startIndex === -1 || endIndex === -1) {
  console.log("Could not find block to replace.");
} else {
  content = content.slice(0, startIndex) + replacement + content.slice(endIndex);
  fs.writeFileSync('src/workers/pdf.worker.ts', content);
  console.log("Patched OCR image support");
}
