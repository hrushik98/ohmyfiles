import fs from 'fs';

let content = fs.readFileSync('src/workers/media.worker.ts', 'utf-8');

const anchor = "  if (job.toolId === 'video-thumbnails') {";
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
    
    if (frames.length === 1 || job.options.output === 'images') {
      // Actually if it's images, the worker currently expects to return a single OutputFile per job in its result array...
      // Wait, compatibilityProcess returns a SINGLE OutputFile. So we MUST zip it, or the main onmessage needs to handle array.
      // Looking at onmessage: files: [file], so it expects one.
      const { zipSync } = await import('fflate');
      const zipData: Record<string, Uint8Array> = {};
      for (const frame of frames) {
        zipData[frame.name] = new Uint8Array(await frame.blob.arrayBuffer());
      }
      const zipped = zipSync(zipData);
      return { name: job.inputs[0].name.replace(/\\.[^.]+$/, '') + '-frames.zip', blob: new Blob([zipped], { type: 'application/zip' }) };
    }
    
    const { zipSync } = await import('fflate');
    const zipData: Record<string, Uint8Array> = {};
    for (const frame of frames) {
      zipData[frame.name] = new Uint8Array(await frame.blob.arrayBuffer());
    }
    const zipped = zipSync(zipData);
    return { name: job.inputs[0].name.replace(/\\.[^.]+$/, '') + '-frames.zip', blob: new Blob([zipped], { type: 'application/zip' }) };
  }
`;

content = content.replace(anchor, gifBlock + anchor);

// Add to the advanced feature array check for nativeProcess throwing
const arrayStr = "['audio-fade', 'audio-merge', 'audio-normalize', 'audio-speed', 'video-convert', 'video-trim', 'video-mix-audio', 'video-crop', 'media-metadata', 'video-rotate', 'video-thumbnails']";
const newArrayStr = "['audio-fade', 'audio-merge', 'audio-normalize', 'audio-speed', 'video-convert', 'video-trim', 'video-mix-audio', 'video-crop', 'media-metadata', 'video-rotate', 'video-thumbnails', 'media-create-gif', 'media-gif-extract']";
content = content.replace(arrayStr, newArrayStr);

fs.writeFileSync('src/workers/media.worker.ts', content, 'utf-8');
console.log("Updated media.worker.ts");
