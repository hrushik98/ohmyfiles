import { loadQpdf } from '../processing/qpdf';
import { compress, metadata, organize, protect, repair, unlock, unlockAadhaar, type QpdfToolOutput } from '../processing/qpdf-tools';
import { addPageNumbers, addWatermark } from '../processing/pdf-stamp';
import { PDFDocument } from 'pdf-lib';
import { WorkerCanvasFactory } from './pdf-render';
import { PDF_EDIT_TOOLS, runPdfEditTool } from './pdf-edit';
import type { OutputFile, WorkerRequest } from '../processing/types';
/** Tools whose whole job runs in the qpdf branch (page numbers and watermark draw with pdf-lib, the rest use qpdf). */
const QPDF_TOOLS = new Set(['pdf-protect', 'pdf-unlock', 'pdf-unlock-aadhaar', 'pdf-compress', 'pdf-repair', 'pdf-organize', 'pdf-metadata', 'pdf-page-numbers', 'pdf-watermark']);
/** pdf-lib refuses every encrypted PDF, including ones that open without a password but restrict editing. */
function encryptedHint(error: unknown): never {
  if (error instanceof Error && /encrypted/i.test(error.message) && !/^[A-Z_]+: /.test(error.message)) throw new Error('PASSWORD_REQUIRED: This PDF is password protected or has editing restrictions. Remove them with Unlock PDF first (no password is needed for restrictions only).');
  throw error;
}
self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
 const {job} = data; const started=performance.now(); const files:OutputFile[]=[]; let engineUsed:string|undefined;
 const progress=(n:number|null,stage:string)=>self.postMessage({type:'progress',jobId:job.id,value:{progress:n,stage}});
 try {
  const base=job.inputs[0].name.replace(/\.[^.]+$/,'');
  
  if (QPDF_TOOLS.has(job.toolId)) {
    const input = new Uint8Array(await job.inputs[0].arrayBuffer());
    let output: QpdfToolOutput;
    if (job.toolId === 'pdf-page-numbers' || job.toolId === 'pdf-watermark') {
      progress(null, job.toolId === 'pdf-watermark' ? 'Adding the watermark' : 'Numbering pages');
      const bytes = await (job.toolId === 'pdf-watermark' ? addWatermark : addPageNumbers)(input, job.options).catch(encryptedHint);
      output = { name: `${base}-${job.toolId === 'pdf-watermark' ? 'watermarked' : 'numbered'}.pdf`, bytes, mimeType: 'application/pdf' };
    } else {
      progress(null, 'Loading the PDF engine');
      const qpdf = await loadQpdf();
      progress(null, 'Working on your PDF');
      const tool = { 'pdf-protect': protect, 'pdf-unlock': unlock, 'pdf-unlock-aadhaar': unlockAadhaar, 'pdf-compress': compress, 'pdf-repair': repair, 'pdf-organize': organize, 'pdf-metadata': metadata }[job.toolId]!;
      output = await tool(qpdf, input, base, job.options);
    }
    files.push({ name: output.name, blob: new Blob([new Uint8Array(output.bytes)], { type: output.mimeType }) });
    self.postMessage({ type: 'result', jobId: job.id, result: { files, inputBytes: job.inputs[0].size, outputBytes: output.bytes.length, processingTimeMs: performance.now() - started, engineUsed: [job.toolId === 'pdf-page-numbers' || job.toolId === 'pdf-watermark' ? 'pdf-lib' : 'qpdf', output.note].filter(Boolean).join(' · ') } });
    return;
  }
  else if (PDF_EDIT_TOOLS.has(job.toolId)) {
    const edited = await runPdfEditTool(job, progress);
    files.push(...edited.files);
    engineUsed = edited.engineUsed;
  }
    else if (job.toolId === 'pdf-extract-text' || job.toolId === 'pdf-to-html') {
    progress(null, 'Loading PDF renderer');
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const handler = await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
    (globalThis as unknown as {pdfjsWorker:unknown}).pdfjsWorker = handler;
    const task = pdfjs.getDocument({
      data: new Uint8Array(await job.inputs[0].arrayBuffer()),
      useWorkerFetch: true, useSystemFonts: false, disableFontFace: true,
      cMapUrl: '/engines/pdf/cmaps/', cMapPacked: true,
      standardFontDataUrl: '/engines/pdf/standard_fonts/',
      wasmUrl: '/engines/pdf/wasm/'
    });
    const pdf = await task.promise;
    
    if (job.toolId === 'pdf-extract-text') {
      const isZip = job.options.outputMode === 'zip';
      const texts: string[] = [];
      const zipData: Record<string, Uint8Array> = {};
      
      for(let n=1; n<=pdf.numPages; n++){
        progress((n-1)/pdf.numPages, `Extracting text from page ${n} of ${pdf.numPages}`);
        const page = await pdf.getPage(n);
        const textContent = await page.getTextContent();
        const text = textContent.items.map((item: any) => item.str).join(' ');
        
        if (isZip) {
          zipData[`page-${n}.txt`] = new TextEncoder().encode(text);
        } else {
          texts.push(`--- Page ${n} ---
${text}`);
        }
        page.cleanup();
      }
      
      if (isZip) {
        const { zipSync } = await import('fflate');
        const zipped = zipSync(zipData);
        files.push({name: `${base}-text.zip`, blob: new Blob([zipped], {type: 'application/zip'})});
      } else {
        files.push({name: `${base}-text.txt`, blob: new Blob([texts.join('\n\n')], {type: 'text/plain'})});
      }
    } else if (job.toolId === 'pdf-to-html') {
      const htmlParts: string[] = [];
      htmlParts.push(`<!DOCTYPE html><html><head><title>${base}</title><style>body{background:#ccc;display:flex;flex-direction:column;align-items:center;padding:20px;gap:20px;} img{max-width:100%;box-shadow:0 4px 10px rgba(0,0,0,0.2);}</style></head><body>`);
      for(let n=1; n<=pdf.numPages; n++){
        progress((n-1)/pdf.numPages, `Rendering page ${n} of ${pdf.numPages} to HTML`);
        const page = await pdf.getPage(n);
        const viewport = page.getViewport({ scale: 1.5 });
        const canvas = new OffscreenCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
        const context = canvas.getContext('2d')!;
        await page.render({ canvas: canvas as unknown as HTMLCanvasElement, canvasContext: context as unknown as CanvasRenderingContext2D, viewport }).promise;
        const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 });
        
        const r = new FileReader();
        const dataUrl = await new Promise<string>(resolve => { r.onload = () => resolve(r.result as string); r.readAsDataURL(blob); });
        
        htmlParts.push(`<div><img src="${dataUrl}" alt="Page ${n}" /></div>`);
        page.cleanup();
      }
      htmlParts.push(`</body></html>`);
      files.push({name: `${base}.html`, blob: new Blob([htmlParts.join('\n')], {type: 'text/html'})});
    }
    await task.destroy();
  }
else if (job.toolId === 'pdf-compare-render') {
    progress(null, 'Loading PDF renderer');
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const handler = await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
    (globalThis as unknown as {pdfjsWorker:unknown}).pdfjsWorker = handler;
    const dpi = Number(job.options.dpi) || 150;
    
    const meta: any = { numPages1: 0, numPages2: 0, text1: '', text2: '' };
    const p1 = Number(job.options.page1) || 1;
    const p2 = Number(job.options.page2) || 1;
    
    for (let i = 0; i < 2; i++) {
      if (!job.inputs[i]) continue;
      const task = pdfjs.getDocument({
        data: new Uint8Array(await job.inputs[i].arrayBuffer()),
        useWorkerFetch: true, useSystemFonts: false, disableFontFace: true,
        CanvasFactory: WorkerCanvasFactory as never,
        cMapUrl: '/engines/pdf/cmaps/', cMapPacked: true,
        standardFontDataUrl: '/engines/pdf/standard_fonts/',
        wasmUrl: '/engines/pdf/wasm/'
      });
      const pdf = await task.promise;
      if (i === 0) meta.numPages1 = pdf.numPages;
      if (i === 1) meta.numPages2 = pdf.numPages;
      
      const targetPageNum = i === 0 ? p1 : p2;
      if (targetPageNum > 0 && targetPageNum <= pdf.numPages) {
        const page = await pdf.getPage(targetPageNum);
        
        // Extract text
        const textContent = await page.getTextContent();
        const text = textContent.items.map((item: any) => item.str).join(' ');
        if (i === 0) meta.text1 = text;
        if (i === 1) meta.text2 = text;
        
        // Render image
        const viewport = page.getViewport({ scale: dpi / 72 });
        const canvas = new OffscreenCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
        const context = canvas.getContext('2d')!;
        await page.render({ canvas: canvas as unknown as HTMLCanvasElement, canvasContext: context as unknown as CanvasRenderingContext2D, viewport }).promise;
        const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
        files.push({ name: `page${i+1}.jpg`, blob });
        page.cleanup();
      }
      await task.destroy();
    }
    
    files.push({ name: 'meta.json', blob: new Blob([JSON.stringify(meta)], { type: 'application/json' }) });
  }
  else if (job.toolId === 'pdf-ocr') {
    progress(null, 'Loading OCR and PDF renderers');
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const handler = await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
    (globalThis as unknown as {pdfjsWorker:unknown}).pdfjsWorker = handler;
    const { createWorker } = await import('tesseract.js');
    const tesseract = await createWorker(String(job.options.language || 'eng'), 1, {
      workerPath: '/engines/tesseract/worker.min.js',
      corePath: '/engines/tesseract',
      langPath: '/engines/tesseract'
    });
    
    try {
      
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
          progress((n - 1) / pdf.numPages, `Rendering and recognizing page ${n} of ${pdf.numPages}`);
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
        progress(0, `Recognizing image`);
        const { data } = await tesseract.recognize(job.inputs[0], { pdfTitle: base }, { pdf: true });
        const pageDoc = await PDFDocument.load(new Uint8Array(data.pdf!));
        const copied = await merged.copyPages(pageDoc, [0]);
        merged.addPage(copied[0]);
      }

      
      files.push({
        name: `${base}-searchable.pdf`,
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

  
  
  else if(job.toolId==='pdf-to-jpg' || job.toolId==='pdf-redact' || job.toolId==='pdf-extract-images') {
   progress(null,'Loading PDF renderer');
   const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs');
   const handler=await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
   (globalThis as unknown as {pdfjsWorker:unknown}).pdfjsWorker=handler;
   const task=pdfjs.getDocument({data:new Uint8Array(await job.inputs[0].arrayBuffer()),useWorkerFetch:true,useSystemFonts:false,disableFontFace:true,CanvasFactory:WorkerCanvasFactory as never, cMapUrl:'/engines/pdf/cmaps/', cMapPacked:true, standardFontDataUrl:'/engines/pdf/standard_fonts/', wasmUrl:'/engines/pdf/wasm/'}); const pdf=await task.promise;
   try { const dpi=Number(job.options.dpi)||150; if(!job.options.preview&&pdf.numPages>100) throw new Error('This version exports up to 100 pages per job. Split the document first.');
    if (job.toolId === 'pdf-extract-images') {
      const { zipSync } = await import('fflate');
      const zipData: Record<string, Uint8Array> = {};
      let imgCount = 0;
      for(let n=1;n<=(job.options.preview?1:pdf.numPages);n++){
        progress((n-1)/pdf.numPages,`Scanning page ${n} of ${pdf.numPages} for images`);
        const page=await pdf.getPage(n);
        const opList = await page.getOperatorList();
        for (let i = 0; i < opList.fnArray.length; i++) {
          if (opList.fnArray[i] === pdfjs.OPS.paintImageXObject) {
            const imgName = opList.argsArray[i][0];
            try {
              const img = await page.objs.get(imgName);
              if (img && img.data) {
                // very simple extraction, relies on raw bytes if possible, but pdfjs gives raw image data.
                // It's safer to draw it to a canvas and get a jpg to ensure correct color space
                const canvas = new OffscreenCanvas(img.width, img.height);
                const ctx = canvas.getContext('2d')!;
                const imgData = new ImageData(new Uint8ClampedArray(img.data), img.width, img.height);
                ctx.putImageData(imgData, 0, 0);
                const blob = await canvas.convertToBlob({ type: 'image/jpeg' });
                zipData[`image-p${n}-${imgName}.jpg`] = new Uint8Array(await blob.arrayBuffer());
                imgCount++;
              }
            } catch (e) { /* ignore unsupported */ }
          }
        }
        page.cleanup();
      }
      if (imgCount === 0) throw new Error('No supported embedded images found.');
      const zipped = zipSync(zipData);
      files.push({name:`${base}-images.zip`, blob: new Blob([zipped], {type: 'application/zip'})});
    } else {
      const out = job.toolId === 'pdf-redact' ? await PDFDocument.create() : null;
      for(let n=1;n<=(job.options.preview?1:pdf.numPages);n++){
        progress((n-1)/pdf.numPages,`Rendering page ${n} of ${pdf.numPages}`);
        const page=await pdf.getPage(n);
        const viewport=page.getViewport({scale:dpi/72});
        if(viewport.width*viewport.height>32_000_000) throw new Error('INSUFFICIENT_MEMORY: Choose a lower DPI.');
        const canvas=new OffscreenCanvas(Math.ceil(viewport.width),Math.ceil(viewport.height));
        const context=canvas.getContext('2d')!;
        await page.render({canvas:canvas as unknown as HTMLCanvasElement,canvasContext:context as unknown as CanvasRenderingContext2D,viewport}).promise;
        
        if (job.toolId === 'pdf-redact') {
          const targetPageNum = Number(job.options.page) || 0; // 0 for all
          if (targetPageNum === 0 || targetPageNum === n) {
            context.fillStyle = 'black';
            context.fillRect(Number(job.options.x)||0, Number(job.options.y)||0, Number(job.options.width)||50, Number(job.options.height)||50);
          }
          const blob = await canvas.convertToBlob({type:'image/jpeg',quality:0.9});
          const img = await out!.embedJpg(await blob.arrayBuffer());
          const outPage = out!.addPage([viewport.width, viewport.height]);
          outPage.drawImage(img, { x: 0, y: 0, width: viewport.width, height: viewport.height });
        } else {
          files.push({name:`${base}-page-${n}.jpg`,blob:await canvas.convertToBlob({type:'image/jpeg',quality:0.9})});
        }
        page.cleanup();
      }
      if (job.toolId === 'pdf-redact') {
        files.push({name:`${base}-redacted.pdf`,blob:new Blob([new Uint8Array(await out!.save())],{type:'application/pdf'})});
      }
    }
   } finally { await task.destroy(); }
  } else throw new Error(`Unknown PDF tool ${job.toolId}.`);
  self.postMessage({type:'result',jobId:job.id,result:{files,inputBytes:job.inputs.reduce((n,f)=>n+f.size,0),outputBytes:files.reduce((n,f)=>n+f.blob.size,0),processingTimeMs:performance.now()-started,engineUsed:engineUsed??(job.toolId==='pdf-to-jpg'?'PDF.js':'pdf-lib')}});
 } catch(error){const message=error instanceof Error?error.message:'Could not read PDF.';const coded=/^[A-Z_]+: /.test(message);if(!coded&&!/encrypt|password/i.test(message))console.error(error);self.postMessage({type:'error',jobId:job.id,error:coded?message:/encrypt|password/i.test(message)?'PASSWORD_REQUIRED: This PDF is password protected. Unlock it before using this tool.':'PROCESSING_FAILED: '+message});}
};

