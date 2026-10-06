import fs from 'fs';
let content = fs.readFileSync('src/workers/media.worker.ts', 'utf8');

content = content.replace(
  /\['audio-merge', 'audio-normalize', 'audio-speed', 'video-convert', 'video-trim'\]/g,
  `['audio-merge', 'audio-normalize', 'audio-speed', 'video-convert', 'video-trim', 'video-mix-audio']`
);

const mixLogic = `
  } else if (job.toolId === 'video-mix-audio') {
    let videoIndex = job.inputs.findIndex(f => f.type.startsWith('video/') || f.name.match(/\\.(mp4|webm|mov|mkv|avi|m4v)$/i));
    let audioIndex = job.inputs.findIndex((f, i) => i !== videoIndex);
    if (videoIndex === -1) videoIndex = 0;
    if (audioIndex === -1) audioIndex = 1;
    
    for (let i = 0; i < job.inputs.length; i++) {
      const ext = job.inputs[i].name.split('.').pop()?.replace(/[^a-z0-9]/gi, '') || 'bin';
      const name = 'input' + i + '.' + ext;
      core.FS.writeFile(name, new Uint8Array(await job.inputs[i].arrayBuffer()));
      args.push('-i', name);
    }
    
    if (job.options.mixMode === 'mix') {
      args.push('-filter_complex', \`[\${videoIndex}:a][\${audioIndex}:a]amix=inputs=2:duration=first[a]\`, '-map', \`\${videoIndex}:v:0\`, '-map', '[a]');
    } else {
      args.push('-map', \`\${videoIndex}:v:0\`, '-map', \`\${audioIndex}:a:0\`);
    }
    args.push('-c:v', 'copy', '-c:a', format === 'webm' ? 'libopus' : 'aac', '-b:a', String(job.options.bitrate || 128) + 'k', '-shortest');
  } else {
`;

content = content.replace(/\} else \{\n\s+args\.push\('-i', source\);/, mixLogic + `    args.push('-i', source);`);

fs.writeFileSync('src/workers/media.worker.ts', content);
console.log('Patched media.worker.ts for mix');
