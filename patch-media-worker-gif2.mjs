import fs from 'fs';

let content = fs.readFileSync('src/workers/media.worker.ts', 'utf-8');

const anchor = "if (job.toolId === 'video-thumbnails') {";
const gifBlock = `
  if (job.toolId === 'media-create-gif') {
    const fps = Number(job.options.fps) || 10;
    const width = Number(job.options.width) || 320;
    const loop = job.options.loop !== false ? 0 : -1;
    args = ['-nostdin','-protocol_whitelist','file,pipe','-i',source, '-vf', \`fps=\${fps},scale=\${width}:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse\`, '-loop', String(loop), out.replace(/\\.[^.]+$/, '.gif')];
    core.exec(...args);
    const bytes = core.FS.readFile(out.replace(/\\.[^.]+$/, '.gif'));
    return { name: job.inputs[0].name.replace(/\\.[^.]+$/, '') + '.gif', blob: new Blob([new Uint8Array(bytes)], { type: 'image/gif' }) };
  } else if (job.toolId === 'media-gif-extract') {
    args = ['-nostdin','-protocol_whitelist','file,pipe','-i',source, '-vsync', '0', 'frame-%04d.png'];
    core.exec(...args);
    
    const frames = [];
    const dir = core.FS.readdir('.');
    for (const f of dir) {
      if (f.startsWith('frame-') && f.endsWith('.png')) {
        const bytes = core.FS.readFile(f);
        frames.push({ name: job.inputs[0].name.replace(/\\.[^.]+$/, '') + '-' + f, blob: new Blob([new Uint8Array(bytes)], { type: 'image/png' }) });
      }
    }
    
    if (job.options.output === 'zip') {
      const { zipSync } = await import('fflate');
      const zipData = {};
      for (const f of frames) {
        zipData[f.name] = new Uint8Array(await f.blob.arrayBuffer());
      }
      const zipped = zipSync(zipData);
      // Wait, returning an array or single file?
      // Process normally returns a single OutputFile, but for zip it's a blob.
      // Wait, media.worker.ts returns a single file from compatibilityProcess usually!
      // But thumbnails returns an array! Wait, compatibilityProcess signature is Promise<OutputFile>. How does thumbnails work?
    }
  }
`;

content = content.replace(anchor, gifBlock + anchor);
fs.writeFileSync('src/workers/media.worker.ts', content, 'utf-8');
console.log("Updated media.worker.ts");
