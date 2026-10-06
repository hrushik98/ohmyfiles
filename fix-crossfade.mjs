import fs from 'fs';
let content = fs.readFileSync('src/workers/media.worker.ts', 'utf8');

const replacement = `
    let filter = '';
    if (job.options.crossfade && job.inputs.length > 1) {
      const d = 2; // 2 seconds crossfade
      for (let i = 1; i < job.inputs.length; i++) {
        if (i === 1) filter += \`[0:a][1:a]acrossfade=d=\${d}[a\${i}];\`;
        else filter += \`[a\${i-1}][\${i}:a]acrossfade=d=\${d}[a\${i}];\`;
      }
      filter = filter.replace(/;$/, '');
      const lastOut = \`[a\${job.inputs.length - 1}]\`;
      args.push('-filter_complex', filter, '-map', lastOut);
    } else {
      filter = inputs.join('') + \`concat=n=\${job.inputs.length}:v=0:a=1[out]\`;
      args.push('-filter_complex', filter, '-map', '[out]');
    }
`;

content = content.replace(/const filter = inputs\.join\(''\) \+ `concat=n=\$\{job\.inputs\.length\}:v=0:a=1\[out\]`;\n    args\.push\('-filter_complex', filter, '-map', '\[out\]'\);/, replacement);

fs.writeFileSync('src/workers/media.worker.ts', content);
console.log('Fixed crossfade');
