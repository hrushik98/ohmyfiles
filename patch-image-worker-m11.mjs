import fs from 'fs';

let content = fs.readFileSync('src/workers/image.worker.ts', 'utf-8');

// Inject the collage/sprite block
const loopStart = "  for (let i = 0; i < job.inputs.length; i++) {";
const multiToolBlock = `  if (job.toolId === 'image-collage' || job.toolId === 'image-sprite-sheet') {
    const o = job.options;
    const padding = Number(o.padding) || 0;
    const gap = Number(o.gap) || 0;
    
    // Load all bitmaps
    const bitmaps = [];
    for (let i = 0; i < job.inputs.length; i++) {
      self.postMessage({ jobId: job.id, type: 'progress', value: { progress: i / job.inputs.length, stage: \`Loading image \${i + 1}\` } });
      bitmaps.push(await createImageBitmap(job.inputs[i]));
      processedInputBytes += job.inputs[i].size;
    }
    
    let cols = Number(o.cols);
    if (job.toolId === 'image-collage') {
      cols = cols || 1;
    } else {
      cols = cols || Math.ceil(Math.sqrt(bitmaps.length)); // sprite sheet auto cols
    }
    const rows = Math.ceil(bitmaps.length / cols);
    
    // Calculate cell dimensions (using max for simplicity)
    let cellW = 0;
    let cellH = 0;
    for (const b of bitmaps) {
      if (b.width > cellW) cellW = b.width;
      if (b.height > cellH) cellH = b.height;
    }
    
    const outW = padding * 2 + cols * cellW + (cols - 1) * gap;
    const outH = padding * 2 + rows * cellH + (rows - 1) * gap;
    
    if (outW * outH > 50_000_000) throw new Error('INSUFFICIENT_MEMORY: Output exceeds 50 megapixels.');
    
    const canvas = new OffscreenCanvas(outW, outH);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    
    if (job.toolId === 'image-collage') {
      ctx.fillStyle = String(o.bgColor || '#ffffff');
      ctx.fillRect(0, 0, outW, outH);
    } // sprite sheet is transparent by default
    
    for (let i = 0; i < bitmaps.length; i++) {
      const b = bitmaps[i];
      const r = Math.floor(i / cols);
      const c = i % cols;
      const x = padding + c * (cellW + gap);
      const y = padding + r * (cellH + gap);
      // center in cell
      const cx = x + (cellW - b.width) / 2;
      const cy = y + (cellH - b.height) / 2;
      ctx.drawImage(b, cx, cy);
      b.close();
    }
    
    const format = job.toolId === 'image-sprite-sheet' ? 'png' : 'webp';
    const mime = 'image/' + format;
    const blob = await canvas.convertToBlob({ type: mime, quality: 0.9 });
    files.push({ name: \`\${job.inputs[0].name.replace(/\\.[^.]+$/, '')}-\${job.toolId.replace('image-', '')}.\${format}\`, blob });
  } else {
    for (let i = 0; i < job.inputs.length; i++) {
      const file = job.inputs[i];
      self.postMessage({ jobId: job.id, type: 'progress', value: { progress: i / job.inputs.length, stage: \`Processing image \${i + 1} of \${job.inputs.length}\` } });
      try { files.push(await processImage(file, job));processedInputBytes+=file.size; } catch (error) { failures.push(\`\${file.name}: \${error instanceof Error ? error.message : 'Could not decode image'}\`); }
    }
  }
`;

content = content.replace("  for (let i = 0; i < job.inputs.length; i++) {\n   const file = job.inputs[i];\n   self.postMessage({ jobId: job.id, type: 'progress', value: { progress: i / job.inputs.length, stage: `Processing image ${i + 1} of ${job.inputs.length}` } });\n   try { files.push(await processImage(file, job));processedInputBytes+=file.size; } catch (error) { failures.push(`${file.name}: ${error instanceof Error ? error.message : 'Could not decode image'}`); }\n  }", multiToolBlock);


// Now inject borders and blur/pixelate inside processImage
const drawImageLine = "ctx.drawImage(bitmap, 0, 0, width, height);";

const bordersBlurBlock = `
    if (job.toolId === 'image-blur-pixelate') {
      ctx.drawImage(bitmap, 0, 0, width, height);
      const bx = Number(o.x) || 0;
      const by = Number(o.y) || 0;
      const bw = Number(o.width) || 100;
      const bh = Number(o.height) || 100;
      const strength = Number(o.strength) || 10;
      
      const regionCanvas = new OffscreenCanvas(bw, bh);
      const regionCtx = regionCanvas.getContext('2d');
      if (regionCtx) {
        regionCtx.drawImage(canvas, bx, by, bw, bh, 0, 0, bw, bh);
        if (o.effect === 'blur') {
          ctx.filter = \`blur(\${strength}px)\`;
          ctx.drawImage(regionCanvas, bx, by);
          ctx.filter = 'none';
        } else {
          // Pixelate
          const smallCanvas = new OffscreenCanvas(Math.max(1, bw / strength), Math.max(1, bh / strength));
          const smallCtx = smallCanvas.getContext('2d');
          if (smallCtx) {
            smallCtx.drawImage(regionCanvas, 0, 0, smallCanvas.width, smallCanvas.height);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(smallCanvas, 0, 0, smallCanvas.width, smallCanvas.height, bx, by, bw, bh);
            ctx.imageSmoothingEnabled = true;
          }
        }
      }
    } else if (job.toolId === 'image-borders') {
      const radius = Number(o.radius) || 0;
      const borderWidth = Number(o.borderWidth) || 0;
      
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = String(o.bgColor || '#ffffff');
      ctx.fillRect(0, 0, width, height);
      
      ctx.save();
      if (radius > 0) {
        ctx.beginPath();
        ctx.moveTo(radius, 0);
        ctx.lineTo(width - radius, 0);
        ctx.quadraticCurveTo(width, 0, width, radius);
        ctx.lineTo(width, height - radius);
        ctx.quadraticCurveTo(width, height, width - radius, height);
        ctx.lineTo(radius, height);
        ctx.quadraticCurveTo(0, height, 0, height - radius);
        ctx.lineTo(0, radius);
        ctx.quadraticCurveTo(0, 0, radius, 0);
        ctx.closePath();
        ctx.clip();
      }
      ctx.drawImage(bitmap, 0, 0, width, height);
      ctx.restore();
      
      if (borderWidth > 0) {
        ctx.lineWidth = borderWidth;
        ctx.strokeStyle = String(o.borderColor || '#000000');
        ctx.stroke(); // It draws on the boundary, so half is outside (clipped) and half inside
        // To draw fully inside:
        ctx.strokeRect(borderWidth / 2, borderWidth / 2, width - borderWidth, height - borderWidth);
      }
    } else {
      ctx.drawImage(bitmap, 0, 0, width, height);
    }
`;

content = content.replace("    ctx.drawImage(bitmap, 0, 0, width, height);", bordersBlurBlock);

fs.writeFileSync('src/workers/image.worker.ts', content, 'utf-8');
console.log("Updated image.worker.ts");
