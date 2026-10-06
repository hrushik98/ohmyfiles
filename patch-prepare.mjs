import fs from 'fs';

let content = fs.readFileSync('scripts/prepare-engines.mjs', 'utf8');
content += `
await mkdir('public/engines/tesseract', {recursive:true});
await cp('node_modules/tesseract.js/dist/worker.min.js', 'public/engines/tesseract/worker.min.js');
await cp('node_modules/tesseract.js-core/tesseract-core.wasm.js', 'public/engines/tesseract/tesseract-core.wasm.js');
await cp('node_modules/tesseract.js-core/tesseract-core-simd.wasm.js', 'public/engines/tesseract/tesseract-core-simd.wasm.js');

import https from 'https';
const fetchFile = (url, dest) => new Promise((resolve, reject) => {
  if (fs.existsSync(dest)) return resolve();
  const file = fs.createWriteStream(dest);
  https.get(url, response => {
    response.pipe(file);
    file.on('finish', () => { file.close(); resolve(); });
  }).on('error', err => { fs.unlink(dest, ()=>{}); reject(err); });
});
await fetchFile('https://tessdata.projectnaptha.com/4.0.0/eng.traineddata.gz', 'public/engines/tesseract/eng.traineddata.gz');
`;

fs.writeFileSync('scripts/prepare-engines.mjs', content);
console.log('Patched prepare-engines');
