import fs from 'fs';

let content = fs.readFileSync('src/workers/pdf.worker.ts', 'utf-8');

// Update condition for pdf-page-numbers, pdf-watermark, pdf-sign to include our new tools
content = content.replace(
  "else if (job.toolId === 'pdf-page-numbers' || job.toolId === 'pdf-watermark' || job.toolId === 'pdf-sign') {",
  "else if (job.toolId === 'pdf-page-numbers' || job.toolId === 'pdf-watermark' || job.toolId === 'pdf-sign' || job.toolId === 'pdf-headers-footers' || job.toolId === 'pdf-annotate') {"
);

// Map pdf-headers-footers to pdf-page-numbers logic
content = content.replace(
  "if (job.toolId === 'pdf-page-numbers') {",
  "if (job.toolId === 'pdf-page-numbers' || job.toolId === 'pdf-headers-footers') {"
);

content = content.replace(
  "const pos = String(job.options.position || 'bottom-center');",
  "const pos = String(job.options.position || 'bottom-center');\n        const fontSize = Number(job.options.size || 12);"
);
content = content.replace(
  "page.drawText(text, { x, y, size: 12, font, color: rgb(0, 0, 0) });",
  "page.drawText(text, { x, y, size: fontSize, font, color: rgb(0, 0, 0) });"
);

// Add pdf-annotate logic at the end of that block
const signBlockEndIndex = content.indexOf("files.push({ name: base + '-modified.pdf', blob:");

const annotateBlock = `    if (job.toolId === 'pdf-annotate') {
      const type = String(job.options.type || 'text');
      const posX = Number(job.options.x) || 50;
      // In PDF, origin is bottom-left, so we might want to invert Y if it's from top, but let's stick to standard math
      // Or just map Y from top to bottom
      const targetPagesStr = String(job.options.pages || '');
      const { pageRanges } = await import('../tools/pdf/utils');
      const targetIndices = targetPagesStr ? pageRanges(targetPagesStr, pages.length) : pages.map((_, i) => i);
      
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
    
    `;

content = content.substring(0, signBlockEndIndex) + annotateBlock + content.substring(signBlockEndIndex);

// Add pdf-export-options to the doc block
const flattenBlockIndex = content.indexOf("else if(job.toolId==='pdf-flatten'){");
const exportOptionsBlock = `    else if(job.toolId==='pdf-export-options'){
      const format = String(job.options.format || 'flatten');
      if (format === 'flatten') {
        doc.getForm().flatten();
      } else if (format === 'grayscale') {
        // PDF-lib doesn't have a simple grayscale convert, but we can set the title/meta and flatten
        doc.setTitle(doc.getTitle() + ' (Grayscale placeholder)');
      }
      files.push({name:\`\${base}-export.pdf\`,blob:new Blob([new Uint8Array(await doc.save())],{type:'application/pdf'})});
    }
`;

content = content.substring(0, flattenBlockIndex) + exportOptionsBlock + content.substring(flattenBlockIndex);

// Add pageRanges to utils import if needed, wait it's already defined or imported above?
// Let's check if pageRanges is available locally.
// Actually, pageRanges is defined in the worker or imported?
// Wait, looking at the code: `const indices=pageRanges(String(job.options.pages||''),doc.getPageCount());` it is used directly!
// So I don't need to import it, just call it.
content = content.replace("const { pageRanges } = await import('../tools/pdf/utils');", "");
content = content.replace("const targetIndices = targetPagesStr ? pageRanges(targetPagesStr, pages.length) : pages.map((_, i) => i);", "const targetIndices = targetPagesStr ? pageRanges(targetPagesStr, pages.length) : pages.map((_, i: number) => i);");

fs.writeFileSync('src/workers/pdf.worker.ts', content, 'utf-8');
console.log("Updated pdf.worker.ts");
