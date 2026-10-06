import fs from 'fs';

let content = fs.readFileSync('src/workers/pdf.worker.ts', 'utf-8');

// Insert pdf-from-images before "} else {" which handles doc loading
const elseIndex = content.lastIndexOf('  } else {');
if (elseIndex === -1) throw new Error("Could not find else { block");

const pdfFromImagesBlock = `  } else if (job.toolId === 'pdf-from-images') {
    const { PDFDocument } = await import('pdf-lib');
    const out = await PDFDocument.create();
    for (let i = 0; i < job.inputs.length; i++) {
      progress(i / job.inputs.length, \`Processing image \${i + 1} of \${job.inputs.length}\`);
      const input = job.inputs[i];
      const bytes = new Uint8Array(await input.arrayBuffer());
      
      let image;
      if (input.type === 'image/png' || input.name.toLowerCase().endsWith('.png')) {
        image = await out.embedPng(bytes);
      } else {
        image = await out.embedJpg(bytes);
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
    const baseName = job.inputs[0].name.replace(/\\.[^/.]+$/, "");
    files.push({ name: \`\${baseName}-from-images.pdf\`, blob: new Blob([new Uint8Array(await out.save())], { type: 'application/pdf' }) });
`;

content = content.substring(0, elseIndex) + pdfFromImagesBlock + content.substring(elseIndex);

// Insert pdf-add-blank-pages inside the else block where `doc` is loaded
const cropIndex = content.indexOf("else if(job.toolId==='pdf-crop'){");
const pdfAddBlankPagesBlock = `    else if(job.toolId==='pdf-add-blank-pages'){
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
      
      files.push({name:\`\${base}-blank-pages.pdf\`,blob:new Blob([new Uint8Array(await doc.save())],{type:'application/pdf'})});
    }
`;

content = content.substring(0, cropIndex) + pdfAddBlankPagesBlock + content.substring(cropIndex);

fs.writeFileSync('src/workers/pdf.worker.ts', content, 'utf-8');
console.log("Patched pdf.worker.ts");
