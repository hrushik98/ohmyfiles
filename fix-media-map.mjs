import fs from 'fs';
let content = fs.readFileSync('src/workers/media.worker.ts', 'utf8');

content = content.replace(
  /else\{args\.push\('-vn','-map','0:a:0','-c:a',format==='wav'\?'pcm_s16le':format==='mp3'\?'libmp3lame':'libopus'\);\}/,
  `else{args.push('-vn'); if (job.toolId !== 'audio-merge') args.push('-map', '0:a:0'); args.push('-c:a', format==='wav'?'pcm_s16le':format==='mp3'?'libmp3lame':'libopus');}`
);

fs.writeFileSync('src/workers/media.worker.ts', content);
console.log('Fixed map in media.worker.ts');
