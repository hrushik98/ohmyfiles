import fs from 'fs';
let content = fs.readFileSync('src/workers/media.worker.ts', 'utf8');

content = content.replace(
  /if \(job\.toolId === 'video-trim'\) \{\n\s+args\.unshift\('-ss', String\(job\.options\.start\), '-t', String\(Number\(job\.options\.end\) - Number\(job\.options\.start\)\)\);\n\s+\}/,
  `if (job.toolId === 'video-trim') { args.push('-ss', String(job.options.start), '-t', String(Number(job.options.end) - Number(job.options.start))); }`
);

fs.writeFileSync('src/workers/media.worker.ts', content);
console.log('Fixed video trim args');
