import { createBrowserQpdfRunner } from 'qpdf-run';
import { PDFDocument, degrees } from 'pdf-lib';
class WorkerCanvasFactory { create(width:number,height:number){const canvas=new OffscreenCanvas(width,height);return {canvas,context:canvas.getContext('2d')!};} reset(item:{canvas:OffscreenCanvas},width:number,height:number){item.canvas.width=width;item.canvas.height=height;} destroy(item:{canvas:OffscreenCanvas|null;context:OffscreenCanvasRenderingContext2D|null}){if(item.canvas){item.canvas.width=0;item.canvas.height=0;}item.canvas=null;item.context=null;} }
import type { OutputFile, WorkerRequest } from '../processing/types';
import { fitPdfToSize, type FitMethod, type RenderablePage } from '../processing/pdf-fit';
export function pageRanges(value: string, count: number) { if (!value.trim()) return Array.from({length:count},(_,i)=>i); const selected: number[] = []; for(const part of value.split(',')) { const match = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(part); if(!match) throw new Error('Enter page ranges such as 1-3, 6, 9-12.'); const start=Number(match[1]); const end=Number(match[2]||match[1]); if(start<1||end>count||end<start) throw new Error(`Page ranges must be between 1 and ${count}.`); for(let n=start;n<=end;n++) if(!selected.includes(n-1)) selected.push(n-1); } return selected; }
self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
 const {job} = data; const started=performance.now(); const files:OutputFile[]=[]; let engineUsed:string|undefined;
 const progress=(n:number|null,stage:string)=>self.postMessage({type:'progress',jobId:job.id,value:{progress:n,stage}});
 try {
  const base=job.inputs[0].name.replace(/\.[^.]+$/,'');
  
  if (['pdf-protect', 'pdf-unlock', 'pdf-unlock-aadhaar', 'pdf-compress', 'pdf-repair'].includes(job.toolId)) {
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
    const { zipSync } = await import('fflate');
    const multiple = job.inputs.length > 1;
    for (let f = 0; f < job.inputs.length; f++) {
      const input = job.inputs[f];
      const name = input.name.replace(/\.[^.]+$/, '');
      const label = multiple ? `${input.name}: ` : '';
      const { pdf, task } = await openPdf(input);
      try {
        if (job.toolId === 'pdf-extract-text') {
          const pages: string[] = [];
          for (let n = 1; n <= pdf.numPages; n++) {
            progress((f + (n - 1) / pdf.numPages) / job.inputs.length, `${label}Extracting text from page ${n} of ${pdf.numPages}`);
            const page = await pdf.getPage(n);
            pages.push(await pageText(page));
            page.cleanup();
          }
          if (!pages.some(text => text.trim())) throw new Error(`${multiple ? input.name + ' has' : 'This PDF has'} no selectable text. It may be a scan or a photo of a page - use OCR PDF to read the text in it.`);
          if (job.options.outputMode === 'zip') {
            const entries: Record<string, Uint8Array> = {};
            pages.forEach((text, i) => { entries[`page-${i + 1}.txt`] = new TextEncoder().encode(text); });
            files.push({ name: `${name}-text.zip`, blob: new Blob([zipSync(entries)], { type: 'application/zip' }) });
          } else {
            files.push({ name: `${name}-text.txt`, blob: new Blob([pages.map((text, i) => `--- Page ${i + 1} ---\n${text}`).join('\n\n')], { type: 'text/plain;charset=utf-8' }) });
          }
        } else {
          const parts: string[] = [];
          for (let n = 1; n <= pdf.numPages; n++) {
            progress((f + (n - 1) / pdf.numPages) / job.inputs.length, `${label}Rendering page ${n} of ${pdf.numPages} to HTML`);
            const page = await pdf.getPage(n);
            const size = page.getViewport({ scale: 1 });
            const { canvas } = await renderPage(page, 2);
            const image = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
            const data = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result as string); reader.onerror = () => reject(reader.error); reader.readAsDataURL(image); });
            // Pages show at their real size (1 pt = 4/3 CSS px) and shrink to fit narrow screens; the image has twice the pixels for sharp text on high-density displays.
            parts.push(`<img src="${data}" width="${Math.round(size.width * 4 / 3)}" height="${Math.round(size.height * 4 / 3)}" alt="Page ${n} of ${pdf.numPages}">`);
            page.cleanup();
          }
          const html = `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${escapeHtml(name)}</title>\n<style>body{margin:0;background:#e5e5e5;display:flex;flex-direction:column;align-items:center;gap:24px;padding:24px 12px}img{display:block;max-width:100%;height:auto;background:#fff;box-shadow:0 2px 10px rgba(0,0,0,.18)}</style>\n</head>\n<body>\n${parts.join('\n')}\n</body>\n</html>\n`;
          files.push({ name: `${name}.html`, blob: new Blob([html], { type: 'text/html;charset=utf-8' }) });
        }
      } finally { await task.destroy(); }
    }
    engineUsed = 'PDF.js';
  }
  else if (job.toolId === 'pdf-page-render') {
    // Internal job for the redaction editor: one page as a JPG plus the page count and the page's displayed size in points.
    const { pdf, task } = await openPdf(job.inputs[0]);
    try {
      const n = Math.min(Math.max(1, Number(job.options.page) || 1), pdf.numPages);
      const page = await pdf.getPage(n);
      const size = page.getViewport({ scale: 1 });
      const { canvas } = await renderPage(page, (Number(job.options.dpi) || 96) / 72);
      files.push({ name: 'page.jpg', blob: await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 }) });
      files.push({ name: 'meta.json', blob: new Blob([JSON.stringify({ numPages: pdf.numPages, page: n, width: size.width, height: size.height })], { type: 'application/json' }) });
      page.cleanup();
    } finally { await task.destroy(); }
  }
  else if (job.toolId === 'pdf-compare-render') {
    // Internal job for the comparison view: one page of each PDF, a difference image and the pages' text.
    if (job.inputs.length < 2) throw new Error('Choose two PDFs to compare.');
    const dpi = Number(job.options.dpi) || 150;
    const meta = { numPages1: 0, numPages2: 0, text1: '', text2: '', changedRatio: 0, changed: false };
    const canvases: (OffscreenCanvas | null)[] = [null, null];
    for (let i = 0; i < 2; i++) {
      const { pdf, task } = await openPdf(job.inputs[i]);
      try {
        if (i === 0) meta.numPages1 = pdf.numPages; else meta.numPages2 = pdf.numPages;
        const n = Number(i === 0 ? job.options.page1 : job.options.page2) || 1;
        if (n >= 1 && n <= pdf.numPages) {
          const page = await pdf.getPage(n);
          const text = await pageText(page);
          if (i === 0) meta.text1 = text; else meta.text2 = text;
          const { canvas } = await renderPage(page, dpi / 72);
          canvases[i] = canvas;
          files.push({ name: `page${i + 1}.jpg`, blob: await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 }) });
          page.cleanup();
        }
      } finally { await task.destroy(); }
    }
    const diff = diffPages(canvases[0], canvases[1]);
    meta.changedRatio = diff.changedRatio;
    meta.changed = diff.changed;
    files.push({ name: 'diff.png', blob: await diff.canvas.convertToBlob({ type: 'image/png' }) });
    files.push({ name: 'meta.json', blob: new Blob([JSON.stringify(meta)], { type: 'application/json' }) });
  }
  else if (job.toolId === 'pdf-compare') {
    if (job.inputs.length < 2) throw new Error('Choose two PDFs to compare.');
    const { StandardFonts, rgb } = await import('pdf-lib');
    const dpi = 100;
    const [a, b] = await Promise.all(job.inputs.slice(0, 2).map(input => openPdf(input)));
    try {
      const report = await PDFDocument.create();
      const font = await report.embedFont(StandardFonts.Helvetica);
      const bold = await report.embedFont(StandardFonts.HelveticaBold);
      const [nameA, nameB] = job.inputs.slice(0, 2).map(input => winAnsi(input.name));
      const total = Math.max(a.pdf.numPages, b.pdf.numPages);
      if (total > 200) throw new Error('This version compares up to 200 pages. Split the documents first.');
      const statuses: string[] = [];
      const pages: { image: Uint8Array; width: number; height: number; status: string }[] = [];
      for (let n = 1; n <= total; n++) {
        progress((n - 1) / total, `Comparing page ${n} of ${total}`);
        const rendered: (OffscreenCanvas | null)[] = [];
        for (const doc of [a.pdf, b.pdf]) {
          if (n > doc.numPages) { rendered.push(null); continue; }
          const page = await doc.getPage(n);
          rendered.push((await renderPage(page, dpi / 72)).canvas);
          page.cleanup();
        }
        const diff = diffPages(rendered[0], rendered[1]);
        const status = !rendered[1] ? `Only in ${nameA}` : !rendered[0] ? `Only in ${nameB}` : diff.changed ? `Differences found (${formatRatio(diff.changedRatio)} of the page changed)` : 'No visible differences';
        statuses.push(status);
        pages.push({ image: new Uint8Array(await (await diff.canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()), width: diff.canvas.width * 72 / dpi, height: diff.canvas.height * 72 / dpi, status });
      }
      const summary = report.addPage([595.28, 841.89]);
      let y = 780;
      const fit = (text: string, size: number, face: typeof font, width: number) => { if (face.widthOfTextAtSize(text, size) <= width) return text; let cut = text; while (cut.length > 1 && face.widthOfTextAtSize(cut + '...', size) > width) cut = cut.slice(0, -1); return cut + '...'; };
      const line = (text: string, size = 11, face = font, color = rgb(0.13, 0.13, 0.13)) => { summary.drawText(fit(text, size, face, 483), { x: 56, y, size, font: face, color }); y -= size + 9; };
      line('PDF comparison', 22, bold); y -= 6;
      line(`A: ${nameA} (${a.pdf.numPages} ${a.pdf.numPages === 1 ? 'page' : 'pages'})`);
      line(`B: ${nameB} (${b.pdf.numPages} ${b.pdf.numPages === 1 ? 'page' : 'pages'})`); y -= 8;
      line('Red marks content only in A (removed). Blue marks content only in B (added). Grey is unchanged.', 10, font, rgb(0.35, 0.35, 0.35)); y -= 10;
      const changedCount = statuses.filter(status => status !== 'No visible differences').length;
      line(changedCount ? `${changedCount} of ${total} ${total === 1 ? 'page differs' : 'pages differ'}.` : 'No visible differences.', 13, bold); y -= 4;
      for (const [i, status] of statuses.entries()) {
        if (y < 80) { line(`...and ${statuses.length - i} more. Every page follows with its differences marked.`, 10); break; }
        line(`Page ${i + 1}: ${status}`, 11, font, status === 'No visible differences' ? rgb(0.35, 0.35, 0.35) : rgb(0.75, 0.1, 0.1));
      }
      for (const [i, item] of pages.entries()) {
        const header = 34;
        const page = report.addPage([item.width, item.height + header]);
        page.drawImage(await report.embedPng(item.image), { x: 0, y: 0, width: item.width, height: item.height });
        page.drawRectangle({ x: 0, y: item.height, width: item.width, height: header, color: rgb(0.96, 0.96, 0.94) });
        page.drawText(fit(`Page ${i + 1}: ${item.status}`, 11, bold, item.width - 28), { x: 14, y: item.height + 12, size: 11, font: bold, color: rgb(0.13, 0.13, 0.13) });
      }
      report.setTitle(`Comparison of ${nameA} and ${nameB}`);
      files.push({ name: `${base}-comparison.pdf`, blob: new Blob([new Uint8Array(await report.save())], { type: 'application/pdf' }) });
    } finally { await Promise.all([a.task.destroy(), b.task.destroy()]); }
    engineUsed = 'PDF.js and pdf-lib';
  }
  else if (job.toolId === 'pdf-ocr') {
    progress(null, 'Loading OCR engine');
    const language = String(job.options.language || 'eng');
    if (!['eng', 'spa', 'fra'].includes(language)) throw new Error('Choose English, Spanish or French.');
    const input = job.inputs[0];
    const isPdf = input.type === 'application/pdf' || /\.pdf$/i.test(input.name);
    // Open the document before loading the OCR engine so a damaged or locked PDF fails fast.
    const source = isPdf ? await openPdf(input) : null;
    const { createWorker } = await import('tesseract.js');
    // Tesseract runs in its own worker; it needs absolute URLs because relative ones do not resolve inside it.
    const engineUrl = new URL('/engines/tesseract', self.location.origin).href;
    let pageProgress = (_value: number) => {};
    const tesseract = await createWorker(language, 1, {
      workerPath: `${engineUrl}/worker.min.js`, corePath: engineUrl, langPath: engineUrl, workerBlobURL: false,
      logger: message => { if (message.status === 'recognizing text') pageProgress(message.progress); }
    });
    try {
      const out = await PDFDocument.create();
      // Places Tesseract's invisible text layer exactly over a page as it is displayed, whatever the page's rotation.
      const overlay = async (page: import('pdf-lib').PDFPage, image: Blob, rotation: number) => {
        const { data } = await tesseract.recognize(image, { pdfTitle: base, pdfTextOnly: true }, { pdf: true });
        const [layer] = await out.embedPdf(new Uint8Array(data.pdf!), [0]);
        const box = page.getCropBox();
        const turned = rotation === 90 || rotation === 270;
        const xScale = (turned ? box.height : box.width) / layer.width;
        const yScale = (turned ? box.width : box.height) / layer.height;
        const origin = rotation === 90 ? { x: box.x + box.width, y: box.y } : rotation === 180 ? { x: box.x + box.width, y: box.y + box.height } : rotation === 270 ? { x: box.x, y: box.y + box.height } : { x: box.x, y: box.y };
        page.drawPage(layer, { ...origin, xScale, yScale, rotate: degrees(rotation) });
      };
      if (source) {
        const { pdf } = source;
        if (pdf.numPages > 50) throw new Error('OCR is limited to 50 pages per job in this version. Split the document first.');
        const original = await PDFDocument.load(await input.arrayBuffer(), { updateMetadata: false });
        const copied = await out.copyPages(original, original.getPageIndices());
        for (let n = 1; n <= pdf.numPages; n++) {
          pageProgress = value => progress((n - 1 + value) / pdf.numPages, `Reading text on page ${n} of ${pdf.numPages}`);
          pageProgress(0);
          const page = await pdf.getPage(n);
          // 300 DPI is what Tesseract is tuned for; very large pages are read at a lower resolution to stay within memory.
          const display = page.getViewport({ scale: 1 });
          const scale = Math.min(300 / 72, Math.sqrt(30_000_000 / (display.width * display.height)));
          const { canvas } = await renderPage(page, scale);
          page.cleanup();
          const target = out.addPage(copied[n - 1]);
          await overlay(target, await canvas.convertToBlob({ type: 'image/png' }), ((target.getRotation().angle % 360) + 360) % 360);
        }
      } else {
        pageProgress = value => progress(value, 'Reading text in the image');
        pageProgress(0);
        const bitmap = await createImageBitmap(input).catch(() => { throw new Error('This image could not be read. Choose a JPG, PNG or WebP file.'); });
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext('2d')!;
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, 0, 0);
        bitmap.close();
        // The page keeps the photo as it is (JPG and PNG bytes untouched) unless the photo needs turning upright or is WebP.
        const bytes = new Uint8Array(await input.arrayBuffer());
        const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
        const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
        const upright = isJpeg ? (await import('exifr')).orientation(input).then(value => !value || value === 1).catch(() => true) : Promise.resolve(true);
        const image = isPng ? await out.embedPng(bytes) : isJpeg && await upright ? await out.embedJpg(bytes) : await out.embedJpg(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 })).arrayBuffer());
        // Size the page as a 300 DPI scan, the usual resolution for documents.
        const page = out.addPage([canvas.width * 72 / 300, canvas.height * 72 / 300]);
        page.drawImage(image, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
        await overlay(page, await canvas.convertToBlob({ type: 'image/png' }), 0);
      }
      out.setTitle(base);
      files.push({ name: `${base}-searchable.pdf`, blob: new Blob([new Uint8Array(await out.save())], { type: 'application/pdf' }) });
      engineUsed = 'Tesseract and PDF.js';
    } finally {
      await tesseract.terminate();
      await source?.task.destroy();
    }
  }

  
  
  else if (job.toolId === 'pdf-page-numbers' || job.toolId === 'pdf-watermark' || job.toolId === 'pdf-sign' || job.toolId === 'pdf-headers-footers' || job.toolId === 'pdf-annotate') {
    const { rgb, degrees, StandardFonts } = await import('pdf-lib');
    const doc = await PDFDocument.load(await job.inputs[0].arrayBuffer());
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const pages = doc.getPages();
    
    for (let i = 0; i < pages.length; i++) {
      const page = pages[i];
      const { width, height } = page.getSize();
      
      if (job.toolId === 'pdf-page-numbers' || job.toolId === 'pdf-headers-footers') {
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

    if (job.toolId === 'pdf-sign' && job.options.signatureImage) {
      const targetPageNum = Math.max(1, Math.min(pages.length, Number(job.options.page) || 1));
      const targetPage = pages[targetPageNum - 1];
      const sigDataUrl = String(job.options.signatureImage);
      const isPng = sigDataUrl.startsWith('data:image/png');
      const base64 = sigDataUrl.split(',')[1];
      const imgBytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
      const sigImage = isPng ? await doc.embedPng(imgBytes) : await doc.embedJpg(imgBytes);
      const imgDims = sigImage.scale(1);
      const targetWidth = Number(job.options.width) || 150;
      const targetHeight = (imgDims.height / imgDims.width) * targetWidth;
      const posX = Number(job.options.x) || 50;
      const posY = Number(job.options.y) || 50;
      targetPage.drawImage(sigImage, {
        x: posX,
        y: targetPage.getHeight() - posY - targetHeight, // PDF coordinate system is bottom-left, invert Y
        width: targetWidth,
        height: targetHeight
      });
    }
    
        if (job.toolId === 'pdf-annotate') {
      const type = String(job.options.type || 'text');
      const posX = Number(job.options.x) || 50;
      // In PDF, origin is bottom-left, so we might want to invert Y if it's from top, but let's stick to standard math
      // Or just map Y from top to bottom
      const targetPagesStr = String(job.options.pages || '');
      
      const targetIndices = targetPagesStr ? pageRanges(targetPagesStr, pages.length) : pages.map((_, i: number) => i);
      
      let imgObj: any = null;
      let imgDims: any = null;
      if (type === 'image' && job.options.image) {
        const sigDataUrl = String(job.options.image);
        const isPng = sigDataUrl.startsWith('data:image/png');
        const base64 = sigDataUrl.split(',')[1];
        const imgBytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
        imgObj = isPng ? await doc.embedPng(imgBytes) : await doc.embedJpg(imgBytes);
        imgDims = imgObj.scale(1);
      }
      
      for (const i of targetIndices) {
        if (i < 0 || i >= pages.length) continue;
        const page = pages[i];
        const posY = Number(job.options.y) || 50;
        const mappedY = page.getHeight() - posY; // invert Y

        if (type === 'text') {
          const text = String(job.options.text || '');
          const size = Number(job.options.size || 12);
          page.drawText(text, { x: posX, y: mappedY - size, size, font, color: rgb(0, 0, 0) });
        } else if (type === 'image' && imgObj) {
          page.drawImage(imgObj, { x: posX, y: mappedY - imgDims.height, width: imgDims.width, height: imgDims.height });
        }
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
  else if (job.toolId === 'pdf-to-jpg') {
    progress(null, 'Loading PDF renderer');
    const { pdf, task } = await openPdf(job.inputs[0]);
    try {
      const dpi = Number(job.options.dpi) || 150;
      if (!job.options.preview && pdf.numPages > 100) throw new Error('This version exports up to 100 pages per job. Split the document first.');
      const count = job.options.preview ? 1 : pdf.numPages;
      for (let n = 1; n <= count; n++) {
        progress((n - 1) / count, `Rendering page ${n} of ${count}`);
        const page = await pdf.getPage(n);
        const { canvas } = await renderPage(page, dpi / 72);
        page.cleanup();
        const jpeg = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer());
        files.push({ name: `${base}-page-${n}.jpg`, blob: new Blob([jpegWithDpi(jpeg, dpi)], { type: 'image/jpeg' }) });
      }
    } finally { await task.destroy(); }
    engineUsed = 'PDF.js';
  }
  else if (job.toolId === 'pdf-redact') {
    // Boxes are fractions of the page as displayed (0 to 1 from the top left), so they do not depend on the resolution.
    const areas = redactionAreas(job.options.areas);
    if (!areas.length) throw new Error('Draw at least one box over the content you want to remove.');
    progress(null, 'Loading PDF renderer');
    const { pdf, task } = await openPdf(job.inputs[0]);
    try {
      const dpi = Number(job.options.dpi) || 150;
      if (pdf.numPages > 100) throw new Error('This version redacts up to 100 pages per job. Split the document first.');
      const missing = areas.find(area => area.page > pdf.numPages);
      if (missing) throw new Error(`This PDF has ${pdf.numPages} ${pdf.numPages === 1 ? 'page' : 'pages'}, so there is no page ${missing.page} to redact.`);
      const out = await PDFDocument.create();
      for (let n = 1; n <= pdf.numPages; n++) {
        progress((n - 1) / pdf.numPages, `Redacting page ${n} of ${pdf.numPages}`);
        const page = await pdf.getPage(n);
        const size = page.getViewport({ scale: 1 });
        const { canvas, context } = await renderPage(page, dpi / 72);
        page.cleanup();
        context.fillStyle = '#000000';
        for (const area of areas.filter(item => item.page === 0 || item.page === n)) {
          const left = Math.floor(area.x * canvas.width), top = Math.floor(area.y * canvas.height);
          context.fillRect(left, top, Math.ceil((area.x + area.width) * canvas.width) - left, Math.ceil((area.y + area.height) * canvas.height) - top);
        }
        const image = await out.embedJpg(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 })).arrayBuffer());
        // The new page keeps the original page's size; only its look survives, as a picture.
        out.addPage([size.width, size.height]).drawImage(image, { x: 0, y: 0, width: size.width, height: size.height });
      }
      files.push({ name: `${base}-redacted.pdf`, blob: new Blob([new Uint8Array(await out.save())], { type: 'application/pdf' }) });
    } finally { await task.destroy(); }
    engineUsed = 'PDF.js and pdf-lib';
  }
  else if (job.toolId === 'pdf-extract-images') {
    progress(null, 'Loading PDF renderer');
    const bytes = new Uint8Array(await job.inputs[0].arrayBuffer());
    const { pdfjs, pdf, task } = await openPdf(job.inputs[0]);
    try {
      const { PDFName, PDFArray, PDFRawStream, PDFRef } = await import('pdf-lib');
      // pdf-lib reads the stored image bytes; PDF.js decodes everything else and says which PDF object each image is.
      const raw = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
      const storedJpeg = (ref: string) => {
        const match = /^(\d+)R(\d*)$/.exec(ref);
        const object = match && raw.context.lookup(PDFRef.of(Number(match[1]), Number(match[2] || 0)));
        if (!(object instanceof PDFRawStream)) return null;
        const filter = object.dict.get(PDFName.of('Filter'));
        const filters = filter instanceof PDFArray ? filter.asArray() : [filter];
        const plainJpeg = filters.length === 1 && filters[0] === PDFName.of('DCTDecode') && !object.dict.has(PDFName.of('SMask')) && !object.dict.has(PDFName.of('Mask')) && !object.dict.has(PDFName.of('Decode'));
        return plainJpeg && object.contents[0] === 0xff && object.contents[1] === 0xd8 ? object.contents : null;
      };
      const seen = new Set<string>();
      const imageOps = new Set<number>([pdfjs.OPS.paintImageXObject, pdfjs.OPS.paintImageXObjectRepeat, pdfjs.OPS.paintInlineImageXObject]);
      for (let n = 1; n <= pdf.numPages; n++) {
        progress((n - 1) / pdf.numPages, `Looking for images on page ${n} of ${pdf.numPages}`);
        const page = await pdf.getPage(n);
        const operators = await page.getOperatorList();
        let onPage = 0;
        for (let i = 0; i < operators.fnArray.length; i++) {
          if (!imageOps.has(operators.fnArray[i])) continue;
          const arg = operators.argsArray[i][0];
          const image = (typeof arg === 'string' ? await new Promise(resolve => (arg.startsWith('g_') ? page.commonObjs : page.objs).get(arg, resolve)) : arg) as DecodedImage | null;
          if (!image || (image.ref && seen.has(image.ref))) continue;
          if (image.ref) seen.add(image.ref);
          const jpeg = image.ref ? storedJpeg(image.ref) : null;
          const blob = jpeg ? new Blob([new Uint8Array(jpeg)], { type: 'image/jpeg' }) : await decodedToPng(image);
          if (!blob) continue;
          onPage++;
          files.push({ name: `${base}-page-${n}-image-${onPage}.${jpeg ? 'jpg' : 'png'}`, blob });
        }
        page.cleanup();
      }
      if (!files.length) throw new Error('This PDF has no embedded images. To save whole pages as pictures, use PDF to JPG.');
    } finally { await task.destroy(); }
    engineUsed = 'PDF.js and pdf-lib';
  } else if (job.toolId === 'pdf-from-images') {
    const { PDFDocument } = await import('pdf-lib');
    const out = await PDFDocument.create();
    for (let i = 0; i < job.inputs.length; i++) {
      progress(i / job.inputs.length, `Processing image ${i + 1} of ${job.inputs.length}`);
      const input = job.inputs[i];
      const bytes = new Uint8Array(await input.arrayBuffer());
      
      let image;
      const sizeTarget = Number(job.options.targetKb) > 0;
      if (sizeTarget && (input.type === 'image/png' || input.name.toLowerCase().endsWith('.png'))) {
        image = await out.embedJpg(await toJpeg(input));
      } else if (input.type === 'image/png' || input.name.toLowerCase().endsWith('.png')) {
        image = await out.embedPng(bytes);
      } else if (bytes[0] === 0xff && bytes[1] === 0xd8) {
        image = await out.embedJpg(bytes);
      } else {
        // WebP, AVIF and others: pdf-lib embeds only JPEG and PNG.
        image = await out.embedJpg(await toJpeg(input));
      }
      
      const dims = image.scale(1);
      const pageSize = String(job.options.pageSize || 'original');
      let pgWidth = dims.width;
      let pgHeight = dims.height;
      
      if (pageSize === 'a4') { pgWidth = 595.28; pgHeight = 841.89; }
      else if (pageSize === 'letter') { pgWidth = 612; pgHeight = 792; }

      const page = out.addPage([pgWidth, pgHeight]);
      
      const fit = String(job.options.fit || 'contain');
      let drawWidth = pgWidth;
      let drawHeight = pgHeight;
      let x = 0;
      let y = 0;
      
      const imgRatio = dims.width / dims.height;
      const pageRatio = pgWidth / pgHeight;
      
      if (fit === 'contain') {
        if (imgRatio > pageRatio) {
          drawWidth = pgWidth;
          drawHeight = drawWidth / imgRatio;
          y = (pgHeight - drawHeight) / 2;
        } else {
          drawHeight = pgHeight;
          drawWidth = drawHeight * imgRatio;
          x = (pgWidth - drawWidth) / 2;
        }
      } else if (fit === 'cover') {
        if (imgRatio > pageRatio) {
          drawHeight = pgHeight;
          drawWidth = drawHeight * imgRatio;
          x = (pgWidth - drawWidth) / 2;
        } else {
          drawWidth = pgWidth;
          drawHeight = drawWidth / imgRatio;
          y = (pgHeight - drawHeight) / 2;
        }
      } else if (fit === 'fill') {
        drawWidth = pgWidth;
        drawHeight = pgHeight;
      }
      
      page.drawImage(image, { x, y, width: drawWidth, height: drawHeight });
    }
    const baseName = job.inputs[0].name.replace(/\.[^/.]+$/, "");
    let pdfBytes = await out.save();
    if (Number(job.options.targetKb) > 0) {
      const fitted = await fitPdfToSize(pdfBytes, Math.round(Number(job.options.targetKb) * 1024), { allowRasterize: true, progress, loadRenderer: () => openRenderer(pdfBytes) });
      pdfBytes = fitted.bytes; engineUsed = fitDescription(fitted.method);
    }
    files.push({ name: `${baseName}-from-images.pdf`, blob: new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' }) });
  } else if (job.toolId === 'pdf-compress-size') {
    const targetKb = Number(job.options.targetKb);
    if (!(targetKb > 0)) throw new Error('Enter the target size in KB.');
    const original = new Uint8Array(await job.inputs[0].arrayBuffer());
    const fitted = await fitPdfToSize(original, Math.round(targetKb * 1024), { allowRasterize: job.options.allowRasterize !== false, progress, loadRenderer: () => openRenderer(original) });
    engineUsed = fitDescription(fitted.method);
    files.push({ name: `${base}-under-${targetKb}kb.pdf`, blob: new Blob([new Uint8Array(fitted.bytes)], { type: 'application/pdf' }) });
  } else {
   const merged=await PDFDocument.create();
   for(let i=0;i<job.inputs.length;i++) {
    progress(i/job.inputs.length,`Reading document ${i+1} of ${job.inputs.length}`);
    const doc=await PDFDocument.load(await job.inputs[i].arrayBuffer());
    if(job.toolId==='pdf-merge') { const pages=await merged.copyPages(doc,doc.getPageIndices()); pages.forEach(page=>merged.addPage(page)); }
    else if(job.toolId==='pdf-rotate'){const indices=pageRanges(String(job.options.pages||''),doc.getPageCount()); indices.forEach(n=>doc.getPage(n).setRotation(degrees((doc.getPage(n).getRotation().angle+Number(job.options.angle||90))%360))); files.push({name:`${base}-rotated.pdf`,blob:new Blob([new Uint8Array(await doc.save())],{type:'application/pdf'})});}
    else if(job.toolId==='pdf-organize'){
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
        else if(job.toolId==='pdf-export-options'){
      const format = String(job.options.format || 'flatten');
      if (format === 'flatten') {
        doc.getForm().flatten();
      } else if (format === 'grayscale') {
        // PDF-lib doesn't have a simple grayscale convert, but we can set the title/meta and flatten
        doc.setTitle(doc.getTitle() + ' (Grayscale placeholder)');
      }
      files.push({name:`${base}-export.pdf`,blob:new Blob([new Uint8Array(await doc.save())],{type:'application/pdf'})});
    }
else if(job.toolId==='pdf-flatten'){
      const form = doc.getForm();
      form.flatten();
      // To flatten annotations, we ideally want to turn them into drawn objects, but pdf-lib doesn't natively flatten all annotations besides form fields.
      // So flattening forms is the best we can do natively.
      files.push({name:`${base}-flattened.pdf`,blob:new Blob([new Uint8Array(await doc.save())],{type:'application/pdf'})});
    }
        else if(job.toolId==='pdf-add-blank-pages'){
      let index = Number(job.options.afterPage);
      if (isNaN(index)) index = doc.getPageCount();
      const count = Number(job.options.count || 1);
      
      let refWidth = 595.28;
      let refHeight = 841.89;
      if (doc.getPageCount() > 0) {
        const refPage = doc.getPage(Math.max(0, Math.min(doc.getPageCount() - 1, index > 0 ? index - 1 : 0)));
        const size = refPage.getSize();
        refWidth = size.width;
        refHeight = size.height;
      }
      
      for (let k = 0; k < count; k++) {
        doc.insertPage(index + k, [refWidth, refHeight]);
      }
      
      files.push({name:`${base}-blank-pages.pdf`,blob:new Blob([new Uint8Array(await doc.save())],{type:'application/pdf'})});
    }
else if(job.toolId==='pdf-crop'){
      const mt = Number(job.options.marginTop || 0);
      const mb = Number(job.options.marginBottom || 0);
      const ml = Number(job.options.marginLeft || 0);
      const mr = Number(job.options.marginRight || 0);
      const pages = doc.getPages();
      for (const page of pages) {
        const { width, height } = page.getSize();
        page.setCropBox(ml, mb, width - ml - mr, height - mt - mb);
      }
      files.push({name:`${base}-cropped.pdf`,blob:new Blob([new Uint8Array(await doc.save())],{type:'application/pdf'})});
    }
    else { const mode=String(job.options.splitMode||'range'); const indices=pageRanges(String(job.options.pages||''),doc.getPageCount()); const groups=mode==='every' ? doc.getPageIndices().map(n=>[n]) : mode==='chunks' ? Array.from({length:Math.ceil(doc.getPageCount()/Number(job.options.chunkSize||1))},(_,n)=>doc.getPageIndices().slice(n*Number(job.options.chunkSize||1),(n+1)*Number(job.options.chunkSize||1))) : [indices]; for(let n=0;n<groups.length;n++){const out=await PDFDocument.create(); (await out.copyPages(doc,groups[n])).forEach(p=>out.addPage(p)); files.push({name:`${base}-split-${n+1}.pdf`,blob:new Blob([new Uint8Array(await out.save())],{type:'application/pdf'})});} }
   }
   if(job.toolId==='pdf-merge'){progress(null,'Writing merged document');files.push({name:`${base}-merged.pdf`,blob:new Blob([new Uint8Array(await merged.save())],{type:'application/pdf'})});}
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

function fitDescription(method: FitMethod): string {
  return method === 'lossless' ? 'Lossless compression' : method === 'images' ? 'Images recompressed, text kept' : 'Pages converted to images, text is no longer selectable';
}

async function toJpeg(file: File): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(file);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer());
}

async function openRenderer(data: Uint8Array) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const handler = await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
  (globalThis as unknown as { pdfjsWorker: unknown }).pdfjsWorker = handler;
  const task = pdfjs.getDocument({ data: data.slice(), useWorkerFetch: true, useSystemFonts: false, disableFontFace: true, CanvasFactory: WorkerCanvasFactory as never, cMapUrl: '/engines/pdf/cmaps/', cMapPacked: true, standardFontDataUrl: '/engines/pdf/standard_fonts/', wasmUrl: '/engines/pdf/wasm/' });
  const pdf = await task.promise;
  return { numPages: pdf.numPages, getPage: (n: number) => pdf.getPage(n) as unknown as Promise<RenderablePage>, destroy: () => task.destroy() };
}


/**
 * Opens a PDF with PDF.js. This file already runs in a web worker, so PDF.js parses on this same thread
 * (its "fake worker") instead of starting a nested one; verbosity is lowered so it does not warn about that.
 */
async function openPdf(input: Blob) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const handler = await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
  (globalThis as unknown as { pdfjsWorker: unknown }).pdfjsWorker = handler;
  const task = pdfjs.getDocument({ data: new Uint8Array(await input.arrayBuffer()), verbosity: pdfjs.VerbosityLevel.ERRORS, useWorkerFetch: true, useSystemFonts: false, disableFontFace: true, CanvasFactory: WorkerCanvasFactory as never, cMapUrl: '/engines/pdf/cmaps/', cMapPacked: true, standardFontDataUrl: '/engines/pdf/standard_fonts/', wasmUrl: '/engines/pdf/wasm/' });
  try { return { pdfjs, task, pdf: await task.promise }; } catch (error) { await task.destroy(); throw error; }
}

type PdfPage = Awaited<ReturnType<Awaited<ReturnType<typeof openPdf>>['pdf']['getPage']>>;

/** Renders a page as displayed (rotation applied) on a white background. */
async function renderPage(page: PdfPage, scale: number) {
  const viewport = page.getViewport({ scale });
  if (viewport.width * viewport.height > 32_000_000) throw new Error('INSUFFICIENT_MEMORY: This page is too large for the chosen resolution. Choose a lower DPI.');
  const canvas = new OffscreenCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  const context = canvas.getContext('2d')!;
  await page.render({ canvas: canvas as unknown as HTMLCanvasElement, canvasContext: context as unknown as CanvasRenderingContext2D, viewport }).promise;
  return { canvas, context };
}

/** The page's selectable text with its line breaks. */
async function pageText(page: PdfPage) {
  const content = await page.getTextContent();
  return content.items.map(item => 'str' in item ? item.str + (item.hasEOL ? '\n' : '') : '').join('').replace(/[ \t]+\n/g, '\n').trim();
}

/** Writes the rendering resolution into a JFIF header, so the image prints at the page's real size. */
function jpegWithDpi(jpeg: Uint8Array<ArrayBuffer>, dpi: number) {
  const jfif = jpeg[2] === 0xff && jpeg[3] === 0xe0 && String.fromCharCode(...jpeg.subarray(6, 11)) === 'JFIF\0';
  if (!jfif) return jpeg;
  const out = jpeg.slice();
  out[13] = 1;
  out[14] = out[16] = dpi >> 8;
  out[15] = out[17] = dpi & 255;
  return out;
}

type RedactionArea = { page: number; x: number; y: number; width: number; height: number };
/** Redaction boxes from the editor: page 0 means every page; coordinates are fractions of the displayed page. */
function redactionAreas(value: unknown): RedactionArea[] {
  let list: unknown;
  try { list = JSON.parse(String(value || '[]')); } catch { throw new Error('The redaction boxes could not be read. Draw them again.'); }
  if (!Array.isArray(list)) return [];
  const unit = (n: unknown) => Math.min(1, Math.max(0, Number(n) || 0));
  return list.map(item => {
    const x = unit(item?.x), y = unit(item?.y);
    return { page: Math.max(0, Math.floor(Number(item?.page) || 0)), x, y, width: Math.min(unit(item?.width), 1 - x), height: Math.min(unit(item?.height), 1 - y) };
  }).filter(area => area.width > 0 && area.height > 0);
}

/** An image as PDF.js hands it over: an ImageBitmap, or raw pixels of a given kind (1 = 1 bit grey, 2 = RGB, 3 = RGBA). */
type DecodedImage = { width: number; height: number; ref?: string | null; bitmap?: ImageBitmap; data?: Uint8Array | Uint8ClampedArray; kind?: number };
async function decodedToPng(image: DecodedImage): Promise<Blob | null> {
  const { width, height } = image;
  if (!width || !height) return null;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d')!;
  if (image.bitmap) context.drawImage(image.bitmap, 0, 0);
  else if (image.data) {
    const src = image.data;
    const rgba = new Uint8ClampedArray(width * height * 4);
    if (image.kind === 3) rgba.set(src.subarray(0, rgba.length));
    else if (image.kind === 2) for (let p = 0, s = 0; p < rgba.length; p += 4, s += 3) { rgba[p] = src[s]; rgba[p + 1] = src[s + 1]; rgba[p + 2] = src[s + 2]; rgba[p + 3] = 255; }
    else if (image.kind === 1) {
      const rowBytes = (width + 7) >> 3;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const value = src[y * rowBytes + (x >> 3)] & (128 >> (x & 7)) ? 255 : 0;
        const p = (y * width + x) * 4;
        rgba[p] = rgba[p + 1] = rgba[p + 2] = value; rgba[p + 3] = 255;
      }
    } else return null;
    context.putImageData(new ImageData(rgba, width, height), 0, 0);
  } else return null;
  return canvas.convertToBlob({ type: 'image/png' });
}

/**
 * Lays two rendered pages over each other from the top left. Content only in the first is red, content only in the
 * second is blue, and unchanged content is light grey. A missing page counts as blank.
 */
function diffPages(a: OffscreenCanvas | null, b: OffscreenCanvas | null) {
  const width = Math.max(a?.width ?? 0, b?.width ?? 0, 1), height = Math.max(a?.height ?? 0, b?.height ?? 0, 1);
  const pixels = (source: OffscreenCanvas | null) => {
    const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    if (source) context.drawImage(source, 0, 0);
    return context.getImageData(0, 0, width, height).data;
  };
  const pa = pixels(a), pb = pixels(b);
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d')!;
  const out = context.createImageData(width, height);
  let changed = 0;
  for (let p = 0; p < pa.length; p += 4) {
    const la = pa[p] * 0.299 + pa[p + 1] * 0.587 + pa[p + 2] * 0.114, lb = pb[p] * 0.299 + pb[p + 1] * 0.587 + pb[p + 2] * 0.114;
    const delta = Math.max(Math.abs(pa[p] - pb[p]), Math.abs(pa[p + 1] - pb[p + 1]), Math.abs(pa[p + 2] - pb[p + 2]));
    if (delta > 48) {
      changed++;
      const [r, g, bl] = la <= lb ? [220, 38, 38] : [37, 99, 235];
      out.data[p] = r; out.data[p + 1] = g; out.data[p + 2] = bl;
    } else {
      out.data[p] = out.data[p + 1] = out.data[p + 2] = 255 - (255 - Math.min(la, lb)) * 0.35;
    }
    out.data[p + 3] = 255;
  }
  context.putImageData(out, 0, 0);
  const changedRatio = changed / (width * height);
  // A few stray pixels are anti-aliasing noise, not a change a person would notice.
  return { canvas, changedRatio, changed: changed > Math.max(16, width * height * 0.00002) };
}

function formatRatio(ratio: number) { return ratio < 0.001 ? 'under 0.1%' : `${(ratio * 100).toFixed(1)}%`; }

function escapeHtml(text: string) { return text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`); }

/** Text for pdf-lib's standard fonts, which only cover Windows-1252: other characters become "?". */
function winAnsi(text: string) { return text.replace(/[^\x20-\x7e\xa0-\xff]/g, '?'); }
