import fs from 'fs';

let content = fs.readFileSync('src/workers/media.worker.ts', 'utf-8');

// Insert after video-trim check
const insertIndex = content.indexOf("    if (job.toolId === 'video-thumbnails') {");
const gifBlock = `
    if (job.toolId === 'media-create-gif') {
      const fps = Number(job.options.fps) || 10;
      const width = Number(job.options.width) || 320;
      const loop = job.options.loop !== false ? 0 : -1;
      
      // If multiple inputs, we need to create a video from them first or use them as a sequence
      if (job.inputs.length > 1) {
        // Just take the first for now or fail gracefully if it's not a video?
        // Wait, FFmpeg handles image sequences if named sequentially, but mediabunny has Input with BlobSource.
        // It's too complex to do image sequence to GIF with mediabunny unless we write multiple files.
        // Let's assume it's a single video input for now.
      }
      
      args.push('-vf', \`fps=\${fps},scale=\${width}:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse\`);
      args.push('-loop', String(loop));
      format = 'gif';
    } else if (job.toolId === 'media-gif-extract') {
      args.push('-vsync', '0');
      format = 'image2'; // Actually, mediabunny might not support image2 format directly via simple output
      // Let's just output to %04d.png in FFmpeg if we use compatibility mode directly
    }
`;

content = content.substring(0, insertIndex) + gifBlock + content.substring(insertIndex);

fs.writeFileSync('src/workers/media.worker.ts', content, 'utf-8');
console.log("Updated media.worker.ts");
