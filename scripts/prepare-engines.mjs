import fs from "fs";
import {mkdir,cp} from 'node:fs/promises';
for(const mode of ['single','multi']) {await mkdir(`public/engines/ffmpeg/${mode}`,{recursive:true}); await cp(`node_modules/@ffmpeg/${mode==='single'?'core':'core-mt'}/dist/esm`,`public/engines/ffmpeg/${mode}`,{recursive:true});}
await mkdir('public/engines/pdf',{recursive:true});
for(const name of ['cmaps','standard_fonts','wasm']) await cp(`node_modules/pdfjs-dist/${name}`,`public/engines/pdf/${name}`,{recursive:true});
await mkdir('public/engines/qpdf',{recursive:true});
await cp('node_modules/qpdf-run/src/worker.js', 'public/engines/qpdf/worker.js');
await cp('node_modules/qpdf-run/src/bytes.js', 'public/engines/qpdf/bytes.js');
await cp('node_modules/qpdf-run/vendor/qpdf/lib/qpdf.js', 'public/engines/qpdf/qpdf.js');
await cp('node_modules/qpdf-run/vendor/qpdf/lib/qpdf.wasm', 'public/engines/qpdf/qpdf.wasm');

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
await fetchFile('https://tessdata.projectnaptha.com/4.0.0/spa.traineddata.gz', 'public/engines/tesseract/spa.traineddata.gz');
await fetchFile('https://tessdata.projectnaptha.com/4.0.0/fra.traineddata.gz', 'public/engines/tesseract/fra.traineddata.gz');


// Background removal model: the data package ships each model as 4 MB chunks listed in resources.json.
// Join the chunks of the one model the app uses into a single file. Nothing else from the package is served.
{
  const dataDir = 'node_modules/@imgly/background-removal-data/dist';
  const model = JSON.parse(fs.readFileSync(`${dataDir}/resources.json`, 'utf8'))['/models/medium'];
  const target = 'public/engines/imgly/isnet-fp16.onnx';
  if (!fs.existsSync(target) || fs.statSync(target).size !== model.size) {
    fs.rmSync('public/engines/imgly', {recursive:true, force:true});
    await mkdir('public/engines/imgly', {recursive:true});
    const bytes = Buffer.concat(model.chunks.map(chunk => fs.readFileSync(`${dataDir}/${chunk.hash}`)));
    if (bytes.length !== model.size) throw new Error(`Background removal model is ${bytes.length} bytes, expected ${model.size}.`);
    fs.writeFileSync(target, bytes);
  }
  // The onnxruntime-web runtime that runs the model. Served from this origin so the Content-Security-Policy can stay strict.
  for (const name of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) await cp(`node_modules/onnxruntime-web/dist/${name}`, `public/engines/imgly/${name}`);
}

import { pipeline, env } from '@xenova/transformers';
env.cacheDir = './public/engines/models';
env.allowLocalModels = true;
env.allowRemoteModels = true;
await pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny');
