import fs from 'node:fs';

const files = ['index.html', 'compositions/captions.html'];
const remoteGsap = /<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/gsap@3\.14\.2\/dist\/gsap\.min\.js"[^>]*><\/script>/g;

for (const path of files) {
  let html = fs.readFileSync(path, 'utf8');
  html = html.replace(remoteGsap, '<script src="assets/js/gsap.min.js"></script>');
  fs.writeFileSync(path, html);
}

let index = fs.readFileSync('index.html', 'utf8');
index = index.replace(
  /(<div\s+id="el-captions"[^>]*)(>)/,
  '$1 data-track-kind="captions"$2',
);
fs.writeFileSync('index.html', index);

const remaining = files.some((path) => /https:\/\/cdn\.jsdelivr\.net\/npm\/gsap/.test(fs.readFileSync(path, 'utf8')));
if (remaining) throw new Error('A remote GSAP script remains in the render graph.');
console.log('Finalized the render graph with local GSAP and an explicit captions track.');
