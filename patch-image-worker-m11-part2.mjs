import fs from 'fs';

let content = fs.readFileSync('src/workers/image.worker.ts', 'utf-8');

// Insert logic inside processImage before normal canvas operations
const resizeBlockIndex = content.indexOf("  if (job.toolId === 'image-resize' || (job.toolId === 'image-batch' && o.resizeMode && o.resizeMode !== 'none')) {");
const paletteBlock = `
  if (job.toolId === 'image-palette') {
    const canvas = new OffscreenCanvas(50, 50);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(bitmap, 0, 0, 50, 50);
    const imgData = ctx.getImageData(0, 0, 50, 50).data;
    
    const count = Number(o.count || 5);
    const colors = new Map<string, number>();
    for (let i = 0; i < imgData.length; i += 4) {
      if (imgData[i+3] < 128) continue; // ignore transparent
      const r = Math.round(imgData[i] / 16) * 16;
      const g = Math.round(imgData[i+1] / 16) * 16;
      const b = Math.round(imgData[i+2] / 16) * 16;
      const hex = '#' + [r,g,b].map(x => Math.min(255, x).toString(16).padStart(2, '0')).join('');
      colors.set(hex, (colors.get(hex) || 0) + 1);
    }
    const sorted = Array.from(colors.entries()).sort((a, b) => b[1] - a[1]).slice(0, count).map(e => e[0]);
    
    if (o.format === 'json') {
      const text = JSON.stringify({ palette: sorted }, null, 2);
      return { name: file.name.replace(/\\.[^.]+$/, '') + '-palette.json', blob: new Blob([text], { type: 'application/json' }) };
    } else {
      const text = sorted.join('\\n');
      return { name: file.name.replace(/\\.[^.]+$/, '') + '-palette.txt', blob: new Blob([text], { type: 'text/plain' }) };
    }
  }
  
  if (job.toolId === 'image-svg-rasterizer') {
    // If we reach here, createImageBitmap worked! We just resize if needed
    width = Number(o.width) || width;
    height = Math.round(bitmap.height * width / bitmap.width);
  }
`;

content = content.substring(0, resizeBlockIndex) + paletteBlock + content.substring(resizeBlockIndex);

fs.writeFileSync('src/workers/image.worker.ts', content, 'utf-8');
console.log("Updated image.worker.ts");
