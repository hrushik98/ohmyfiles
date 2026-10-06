import fs from 'fs';
let content = fs.readFileSync('src/workers/media.worker.ts', 'utf8');

const regex = /const args=\['-nostdin','-protocol_whitelist','file,pipe','-i',source\];[\s\S]*?if\(job\.toolId==='video-trim'\)/;

const newArgsLogic = `
  let args = ['-nostdin', '-protocol_whitelist', 'file,pipe'];
  if (job.toolId === 'audio-merge' || job.toolId === 'video-mix-audio') {
    const inputs = [];
    for (let i = 0; i < job.inputs.length; i++) {
      const ext = job.inputs[i].name.split('.').pop()?.replace(/[^a-z0-9]/gi, '') || 'bin';
      const name = 'input' + i + '.' + ext;
      core.FS.writeFile(name, new Uint8Array(await job.inputs[i].arrayBuffer()));
      args.push('-i', name);
      inputs.push(\`[\${i}:a]\`);
    }
    
    if (job.toolId === 'audio-merge') {
      let filter = '';
      if (job.options.crossfade && job.inputs.length > 1) {
        const d = 2;
        for (let i = 1; i < job.inputs.length; i++) {
          if (i === 1) filter += \`[0:a][1:a]acrossfade=d=\${d}[a\${i}];\`;
          else filter += \`[a\${i-1}][\${i}:a]acrossfade=d=\${d}[a\${i}];\`;
        }
        filter = filter.replace(/;$/, '');
        args.push('-filter_complex', filter, '-map', \`[a\${job.inputs.length - 1}]\`);
      } else {
        filter = inputs.join('') + \`concat=n=\${job.inputs.length}:v=0:a=1[out]\`;
        args.push('-filter_complex', filter, '-map', '[out]');
      }
    } else {
      let videoIndex = job.inputs.findIndex(f => f.type.startsWith('video/') || f.name.match(/\\.(mp4|webm|mov|mkv|avi|m4v)$/i));
      let audioIndex = job.inputs.findIndex((f, i) => i !== videoIndex);
      if (videoIndex === -1) videoIndex = 0;
      if (audioIndex === -1) audioIndex = 1;
      
      if (job.options.mixMode === 'mix') {
        args.push('-filter_complex', \`[\${videoIndex}:a][\${audioIndex}:a]amix=inputs=2:duration=first[a]\`, '-map', \`\${videoIndex}:v:0\`, '-map', '[a]');
      } else {
        args.push('-map', \`\${videoIndex}:v:0\`, '-map', \`\${audioIndex}:a:0\`);
      }
      args.push('-c:v', 'copy', '-c:a', format === 'webm' ? 'libopus' : 'aac', '-b:a', String(job.options.bitrate || 128) + 'k', '-shortest');
    }
  } else {
    args.push('-i', source);
    if (job.toolId === 'audio-normalize') {
      const isLoudness = job.options.normalizeLevel === 'loudness';
      args.push('-af', isLoudness ? 'loudnorm=I=-14:LRA=11:TP=-1' : 'volume=10dB,alimiter=limit=-1dB');
    } else if (job.toolId === 'audio-speed') {
      const speed = Number(job.options.speed) || 1.0;
      const preservePitch = job.options.preservePitch !== false;
      args.push('-af', preservePitch ? \`atempo=\${speed}\` : \`asetrate=44100*\${speed},aresample=44100\`);
    }
  }
  if (job.toolId === 'video-trim')
`;

content = content.replace(regex, newArgsLogic);

fs.writeFileSync('src/workers/media.worker.ts', content);
console.log('Rewrote media worker args completely');
