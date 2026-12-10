import { createBrowserQpdfRunner } from 'qpdf-run';
import { PDFDocument, degrees } from 'pdf-lib';
import { WorkerCanvasFactory } from './pdf-render';
import { PDF_EDIT_TOOLS, runPdfEditTool } from './pdf-edit';
import type { OutputFile, WorkerRequest } from '../processing/types';
self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
 const {job} = data; const started=performance.now(); const files:OutputFile[]=[]; let engineUsed:string|undefined;
 const progress=(n:number|null,stage:string)=>self.postMessage({type:'progress',jobId:job.id,value:{progress:n,stage}});
 try {
  const base=job.inputs[0].name.replace(/\.[^.]+$/,'');
  
  if (PDF_EDIT_TOOLS.has(job.toolId)) {
    const edited = await runPdfEditTool(job, progress);
    files.push(...edited.files);
    engineUsed = edited.engineUsed;
  }
  else if (['pdf-protect', 'pdf-unlock', 'pdf-unlock-aadhaar', 'pdf-compress', 'pdf-repair'].includes(job.toolId)) {
    progress(null, 'Loading QPDF engine');
    const runner = await createBrowserQpdfRunner({
      workerUrl: '/engines/qpdf/worker.js',
      qpdfJsUrl: '/engines/qpdf/qpdf.js',
      wasmUrl: '/engines/qpdf/qpdf.wasm'
    });
    
    try {
      for (let i = 0; i < job.inputs.length; i++) {
        progress(i / job.inputs.length, `Processing document ${i + 1} of ${job.inputs.length}`);
        const inputName = `input-${i}.pdf`;
        const outputName = `output-${i}.pdf`;
        let args: string[] = [];
        const password = String(job.options.password || '');
        
        if (job.toolId === 'pdf-protect') {
          if (!password) throw new Error('A password is required.');
          args = ['--encrypt', password, password, '256', '--', inputName, outputName];
        } else if (job.toolId === 'pdf-unlock') {
          if (!password) throw new Error('A password is required.');
          args = ['--password=' + password, '--decrypt', inputName, outputName];
        } else if (job.toolId === 'pdf-compress') {
          const level = job.options.level || 'balanced';
          args = ['--linearize', '--stream-data=compress'];
          if (level === 'strong') args.push('--recompress-flate');
          args.push(inputName, outputName);
        } else if (job.toolId === 'pdf-repair') {
          args = ['--qdf', inputName, outputName];
        }
        
        let outputBytes: Uint8Array | ArrayBuffer;
        if (job.toolId === 'pdf-unlock-aadhaar') {
          const input = await job.inputs[i].arrayBuffer();
          let opened: Uint8Array | ArrayBuffer | null = null;
          for (const candidate of aadhaarPasswords(String(job.options.aadhaarName || ''), String(job.options.birthYear || ''))) {
            try { opened = await runner.runOne({ input: input.slice(0), inputName, outputName, args: ['--password=' + candidate, '--decrypt', inputName, outputName] }); break; } catch { /* try the next likely password */ }
          }
          if (!opened) throw new Error('This name and year of birth did not open the PDF. Check that the name matches your Aadhaar exactly, including spelling, and that the year is right.');
          outputBytes = opened;
        } else {
          outputBytes = await runner.runOne({
            input: await job.inputs[i].arrayBuffer(),
            inputName,
            outputName,
            args
          });
        }
        
        let finalName = `${base}-${job.toolId.split('-')[1]}.pdf`;
        if (job.inputs.length > 1) finalName = `${job.inputs[i].name.replace(/\.[^.]+$/, '')}-${job.toolId.split('-')[1]}.pdf`;
        
        files.push({ name: finalName, blob: new Blob([new Uint8Array(outputBytes)], { type: 'application/pdf' }) });
      }
      self.postMessage({
        type: 'result',
        jobId: job.id,
        result: {
          files,
          inputBytes: job.inputs.reduce((n, f) => n + f.size, 0),
          outputBytes: files.reduce((n, f) => n + f.blob.size, 0),
          processingTimeMs: performance.now() - started,
          engineUsed: 'qpdf'
        }
      });
      return;
    } finally {
      await runner.destroy();
    }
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

  
  
  else if (job.toolId === 'pdf-page-numbers' || job.toolId === 'pdf-watermark') {
    const { rgb, degrees, StandardFonts } = await import('pdf-lib');
    const doc = await PDFDocument.load(await job.inputs[0].arrayBuffer());
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const pages = doc.getPages();
    
    for (let i = 0; i < pages.length; i++) {
      const page = pages[i];
      const { width, height } = page.getSize();
      
      if (job.toolId === 'pdf-page-numbers') {
        const format = String(job.options.format || 'Page {n} of {total}');
        const text = format.replace('{n}', String(i + 1)).replace('{total}', String(pages.length));
        const pos = String(job.options.position || 'bottom-center');
        const fontSize = Number(job.options.size || 12);
        let x = width / 2 - font.widthOfTextAtSize(text, 12) / 2;
        let y = 30;
        if (pos === 'bottom-right') { x = width - 50 - font.widthOfTextAtSize(text, 12); y = 30; }
        else if (pos === 'top-center') { y = height - 30; }
        else if (pos === 'top-right') { x = width - 50 - font.widthOfTextAtSize(text, 12); y = height - 30; }
        page.drawText(text, { x, y, size: fontSize, font, color: rgb(0, 0, 0) });
      } 
      else if (job.toolId === 'pdf-watermark') {
        const text = String(job.options.watermarkText || 'CONFIDENTIAL');
        const opacity = Number(job.options.opacity || 50) / 100;
        const angle = Number(job.options.angle || 45);
        const size = 60;
        const textWidth = font.widthOfTextAtSize(text, size);
        page.drawText(text, {
          x: width / 2 - textWidth / 2,
          y: height / 2,
          size,
          font,
          color: rgb(0.5, 0.5, 0.5),
          opacity,
          rotate: degrees(angle)
        });
      }
    }

    files.push({ name: base + '-modified.pdf', blob: new Blob([new Uint8Array(await doc.save())], { type: 'application/pdf' }) });
    self.postMessage({
      type: 'result',
      jobId: job.id,
      result: {
        files,
        inputBytes: job.inputs[0].size,
        outputBytes: files[0].blob.size,
        processingTimeMs: performance.now() - started,
        engineUsed: 'pdf-lib'
      }
    });
    return;
  }

  else if (job.toolId === 'pdf-metadata') {
    const doc = await PDFDocument.load(await job.inputs[0].arrayBuffer());
    const metadata = {
      title: doc.getTitle(),
      author: doc.getAuthor(),
      subject: doc.getSubject(),
      creator: doc.getCreator(),
      keywords: doc.getKeywords(),
      producer: doc.getProducer(),
      creationDate: doc.getCreationDate()?.toISOString(),
      modificationDate: doc.getModificationDate()?.toISOString()
    };
    const text = JSON.stringify(metadata, null, 2);
    files.push({ name: base + '-metadata.txt', blob: new Blob([text], { type: 'text/plain' }) });
    self.postMessage({
      type: 'result',
      jobId: job.id,
      result: {
        files,
        inputBytes: job.inputs[0].size,
        outputBytes: files[0].blob.size,
        processingTimeMs: performance.now() - started,
        engineUsed: 'pdf-lib'
      }
    });
    return;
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
  } else {
   for(let i=0;i<job.inputs.length;i++) {
    progress(i/job.inputs.length,`Reading document ${i+1} of ${job.inputs.length}`);
    const doc=await PDFDocument.load(await job.inputs[i].arrayBuffer());
        if(job.toolId==='pdf-organize'){
      const config = JSON.parse(String(job.options.pages || '[]'));
      const out = await PDFDocument.create();
      for (const { index, rotate } of config) {
        if (index >= 0 && index < doc.getPageCount()) {
          const [copied] = await out.copyPages(doc, [index]);
          if (rotate) copied.setRotation(degrees((copied.getRotation().angle + Number(rotate)) % 360));
          out.addPage(copied);
        }
      }
      files.push({name:`${base}-organized.pdf`,blob:new Blob([new Uint8Array(await out.save())],{type:'application/pdf'})});
    }
    else throw new Error(`Unknown PDF tool ${job.toolId}.`);
   }
  }
  self.postMessage({type:'result',jobId:job.id,result:{files,inputBytes:job.inputs.reduce((n,f)=>n+f.size,0),outputBytes:files.reduce((n,f)=>n+f.blob.size,0),processingTimeMs:performance.now()-started,engineUsed:engineUsed??(job.toolId==='pdf-to-jpg'?'PDF.js':'pdf-lib')}});
 } catch(error){console.error(error);const message=error instanceof Error?error.message:'Could not read PDF.';self.postMessage({type:'error',jobId:job.id,error:/encrypt|password/i.test(message)?'PASSWORD_REQUIRED: This PDF is password protected. Unlock it before using this tool.':'PROCESSING_FAILED: '+message});}
};

/** e-Aadhaar PDFs use the first four letters of the name in capitals plus the birth year (YYYY). */
export function aadhaarPasswords(name: string, year: string): string[] {
  const yyyy = year.trim();
  if (!/^\d{4}$/.test(yyyy)) throw new Error('Enter the year of birth as 4 digits, for example 1994.');
  const upper = name.trim().toUpperCase();
  const letters = upper.replace(/[^A-Z]/g, '');
  if (!letters) throw new Error('Enter your name as it is printed on your Aadhaar.');
  const candidates = [letters.slice(0, 4), upper.replace(/\s+/g, ' ').slice(0, 4), upper.split(/\s+/).pop()!.replace(/[^A-Z]/g, '').slice(0, 4)];
  return [...new Set(candidates.filter(Boolean).map(prefix => prefix + yyyy))];
}
