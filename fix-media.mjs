import fs from 'fs';

let content = fs.readFileSync('src/workers/media.worker.ts', 'utf8');

const replacement = `
  let args = ['-nostdin', '-protocol_whitelist', 'file,pipe'];
  if (job.toolId === 'audio-merge') {
    const inputs = [];
    for (let i = 0; i < job.inputs.length; i++) {
      const ext = job.inputs[i].name.split('.').pop()?.replace(/[^a-z0-9]/gi, '') || 'bin';
      const name = 'input' + i + '.' + ext;
      core.FS.writeFile(name, new Uint8Array(await job.inputs[i].arrayBuffer()));
      args.push('-i', name);
      inputs.push(\`[\${i}:a]\`);
    }
    const filter = inputs.join('') + \`concat=n=\${job.inputs.length}:v=0:a=1[out]\`;
    args.push('-filter_complex', filter, '-map', '[out]');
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
`;

content = content.replace(/const args=\['-nostdin','-protocol_whitelist','file,pipe','-i',source\];\n  if \(\['audio-merge', 'audio-normalize', 'audio-speed'\]\.includes\(job\.toolId\)\) \{[\s\S]*?\} else/, replacement);

fs.writeFileSync('src/workers/media.worker.ts', content);
console.log('Fixed media.worker.ts args logic');
