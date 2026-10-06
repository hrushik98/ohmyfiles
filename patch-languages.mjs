import fs from 'fs';

let content = fs.readFileSync('scripts/prepare-engines.mjs', 'utf8');

const downloads = `
await fetchFile('https://tessdata.projectnaptha.com/4.0.0/eng.traineddata.gz', 'public/engines/tesseract/eng.traineddata.gz');
await fetchFile('https://tessdata.projectnaptha.com/4.0.0/spa.traineddata.gz', 'public/engines/tesseract/spa.traineddata.gz');
await fetchFile('https://tessdata.projectnaptha.com/4.0.0/fra.traineddata.gz', 'public/engines/tesseract/fra.traineddata.gz');
`;

content = content.replace(/await fetchFile\('https:\/\/tessdata\.projectnaptha\.com\/4\.0\.0\/eng\.traineddata\.gz', 'public\/engines\/tesseract\/eng\.traineddata\.gz'\);/, downloads);

fs.writeFileSync('scripts/prepare-engines.mjs', content);
console.log('Patched prepare-engines for languages');
