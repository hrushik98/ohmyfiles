import { createWorker } from 'tesseract.js';
async function test() {
  const worker = await createWorker('eng', 1, {
    workerPath: './node_modules/tesseract.js/dist/worker.min.js',
    corePath: './node_modules/tesseract.js-core',
  });
  console.log("Worker created");
  // const { data } = await worker.recognize('test.png', { pdfTitle: 'Test' }, { pdf: true });
  // console.log("Keys:", Object.keys(data));
  await worker.terminate();
}
test().catch(console.error);
