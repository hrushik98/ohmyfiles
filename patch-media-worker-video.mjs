import fs from 'fs';
let content = fs.readFileSync('src/workers/media.worker.ts', 'utf8');

const forceCompatibility = `
  if (['audio-merge', 'audio-normalize', 'audio-speed', 'video-convert', 'video-trim'].includes(job.toolId)) {
    throw new Error('This advanced feature requires the compatibility engine.');
  }
`;
content = content.replace(/if \(\['audio-merge', 'audio-normalize', 'audio-speed'\]\.includes\(job\.toolId\)\) \{/, forceCompatibility);

const videoArgs = `
  if (video) {
    if ((job.toolId === 'video-convert' && job.options.remux) || (job.toolId === 'video-trim' && job.options.fastTrim)) {
      args.push('-c', 'copy');
    } else {
      args.push('-map', '0:v:0', '-map', '0:a:0?', '-c:v', format === 'webm' ? 'libvpx-vp9' : 'libx264', '-b:v', String(job.options.videoBitrate || 2000) + 'k');
      if (Number(job.options.height)) args.push('-vf', \`scale=-2:\${Number(job.options.height)}\`);
      if (format === 'mp4') args.push('-preset', 'ultrafast');
      args.push('-c:a', format === 'webm' ? 'libopus' : 'aac');
    }
    if (job.toolId === 'video-trim') {
      args.unshift('-ss', String(job.options.start), '-t', String(Number(job.options.end) - Number(job.options.start)));
    }
  } else {
`;
content = content.replace(/if\(video\)\{args\.push\('-map','0:v:0','-map','0:a:0\?','-c:v',format==='webm'\?'libvpx-vp9':'libx264','-b:v',String\(job\.options\.videoBitrate\|\|2000\)\+'k'\);if\(Number\(job\.options\.height\)\)args\.push\('-vf',`scale=-2:\$\{Number\(job\.options\.height\)\}`\);if\(format==='mp4'\)args\.push\('-preset','ultrafast'\);args\.push\('-c:a',format==='webm'\?'libopus':'aac'\);\}\n\s+else\{/, videoArgs);

fs.writeFileSync('src/workers/media.worker.ts', content);
console.log('Patched media.worker.ts for video tools');
