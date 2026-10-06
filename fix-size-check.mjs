import fs from 'fs';
let content = fs.readFileSync('src/workers/media.worker.ts', 'utf8');

content = content.replace(/if\(job\.inputs\[0\]\.size>128\*1024\*\*2\)/g, "if(job.inputs.reduce((sum, f) => sum + f.size, 0)>128*1024**2)");

fs.writeFileSync('src/workers/media.worker.ts', content);
console.log('Fixed size check');
