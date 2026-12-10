import { createCanvas } from '@napi-rs/canvas';
import { zipSync, strToU8, unzipSync } from 'fflate';
import { PDFDocument, PDFName, PDFString, StandardFonts, degrees } from 'pdf-lib';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const dir = 'tests/fixtures';
await mkdir(dir, { recursive: true });

for (const [name, pageCount] of [['one', 2], ['two', 3]]) {
  const pdf = await PDFDocument.create();
  for (let index = 0; index < pageCount; index += 1) {
    const page = pdf.addPage([300, 200]);
    page.drawText(`PRIVATE_FIXTURE_${name}_${index}`, { x: 30, y: 100, size: 12 });
  }
  await writeFile(`${dir}/${name}.pdf`, await pdf.save());
}

const imageCanvas = createCanvas(1920, 1080);
const imageContext = imageCanvas.getContext('2d');
imageContext.fillStyle = '#a5c859';
imageContext.fillRect(0, 0, 960, 1080);
imageContext.fillStyle = '#7439a7';
imageContext.fillRect(960, 0, 960, 1080);
await writeFile(`${dir}/私密-image.png`, imageCanvas.toBuffer('image/png'));

const aiCanvas = createCanvas(32, 32);
const aiContext = aiCanvas.getContext('2d');
aiContext.fillStyle = '#f7f6ef';
aiContext.fillRect(0, 0, 32, 32);
aiContext.fillStyle = '#4b6c42';
aiContext.fillRect(5, 5, 22, 22);
aiContext.fillStyle = '#d8e2c4';
aiContext.fillRect(9, 9, 14, 14);
await writeFile(`${dir}/ai-src.png`, aiCanvas.toBuffer('image/png'));

const maskCanvas = createCanvas(32, 32);
const maskContext = maskCanvas.getContext('2d');
maskContext.fillStyle = '#000';
maskContext.fillRect(0, 0, 32, 32);
maskContext.fillStyle = '#fff';
maskContext.fillRect(10, 7, 12, 18);
await writeFile(`${dir}/ai-mask.png`, maskCanvas.toBuffer('image/png'));

const sampleRate = 44100;
const audioSeconds = 10;
const sampleCount = sampleRate * audioSeconds;
const wav = Buffer.alloc(44 + sampleCount * 2);
wav.write('RIFF');
wav.writeUInt32LE(wav.length - 8, 4);
wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(sampleRate, 24);
wav.writeUInt32LE(sampleRate * 2, 28);
wav.writeUInt16LE(2, 32);
wav.writeUInt16LE(16, 34);
wav.write('data', 36);
wav.writeUInt32LE(sampleCount * 2, 40);
for (let index = 0; index < sampleCount; index += 1) {
  const value = Math.sin((index / sampleRate) * 440 * Math.PI * 2) * 10000;
  wav.writeInt16LE(Math.round(value), 44 + index * 2);
}
await writeFile(`${dir}/private-audio.wav`, wav);

const docx = {
  '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`),
  '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`),
  'word/document.xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Private Fixture Title</w:t></w:r></w:p><w:p><w:r><w:t>Hello world</w:t></w:r></w:p><w:sectPr/></w:body></w:document>`),
};
await writeFile(`${dir}/sample.docx`, zipSync(docx));

const xlsx = {
  '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`),
  '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
  'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`),
  'xl/_rels/workbook.xml.rels': strToU8(`<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`),
  'xl/worksheets/sheet1.xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Name</t></is></c><c r="B1" t="inlineStr"><is><t>Code</t></is></c><c r="C1" t="inlineStr"><is><t>Note</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>alice</t></is></c><c r="B2" t="inlineStr"><is><t>00123</t></is></c><c r="C2" t="inlineStr"><is><t>hello, world</t></is></c></row><row r="3"><c r="A3" t="inlineStr"><is><t>bob</t></is></c><c r="B3" t="inlineStr"><is><t>=2+2</t></is></c><c r="C3" t="inlineStr"><is><t>fixture</t></is></c></row></sheetData></worksheet>`),
};
await writeFile(`${dir}/sample.xlsx`, zipSync(xlsx));

const sampleArchive = zipSync({
  'hello.txt': strToU8('Hello from a local archive fixture.'),
  'notes/readme.txt': strToU8('Two entries, no network content.'),
});
const unsafeArchive = zipSync({ '../evil.txt': strToU8('Path traversal fixture.') });
if (!Object.hasOwn(unzipSync(unsafeArchive), '../evil.txt')) {
  throw new Error('The generated unsafe archive lost its traversal path.');
}
await writeFile(`${dir}/sample.zip`, sampleArchive);
await writeFile(`${dir}/evil.zip`, unsafeArchive);

await writeFile(`${dir}/sample.txt`, 'INFO: warm start\nERROR: failed request\nL2: retain line index\nA final normal line.\n');
await writeFile(`${dir}/sample.csv`, 'name,code,note\nalice,00123,"hello, world"\nbob,00200,ready\n');
await writeFile(`${dir}/ai-doc.txt`, 'Invoice 1001\nAmount due: 125 dollars\nThe invoice is ready for review.\nCustomer: Example Co.\n');
await writeFile(`${dir}/corrupted.pdf`, 'NOT_A_PDF_PRIVATE');
await writeFile(`${dir}/empty.pdf`, '');

execFileSync('ffmpeg', [
  '-hide_banner', '-loglevel', 'error',
  '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=24',
  '-i', `${dir}/private-audio.wav`, '-t', '2',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-y', `${dir}/private-video.mp4`,
]);

// A heavy, photo-like A4 scan (150 DPI with sensor noise) and a two-page PDF made of it with real text on top.
execFileSync('ffmpeg', [
  '-hide_banner', '-loglevel', 'error',
  '-f', 'lavfi', '-i', 'testsrc2=size=1240x1754:rate=1', '-vf', 'noise=alls=35:allf=u',
  '-frames:v', '1', '-q:v', '2', '-y', `${dir}/scan.jpg`,
]);
{
  const pdf = await PDFDocument.create();
  const scan = await pdf.embedJpg(await readFile(`${dir}/scan.jpg`));
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (let index = 0; index < 2; index += 1) {
    const page = pdf.addPage([595.28, 841.89]);
    page.drawImage(scan, { x: 0, y: 0, width: 595.28, height: 841.89 });
    page.drawText(`SELECTABLE SCAN TEXT ${index + 1}`, { x: 40, y: 40, size: 18, font });
  }
  await writeFile(`${dir}/scan.pdf`, await pdf.save());
}
// The same kind of page stored losslessly (PNG), so only turning pages into images can shrink it.
execFileSync('ffmpeg', [
  '-hide_banner', '-loglevel', 'error',
  '-f', 'lavfi', '-i', 'testsrc2=size=827x1169:rate=1', '-vf', 'noise=alls=35:allf=u',
  '-frames:v', '1', '-y', `${dir}/scan-lossless.png`,
]);
{
  const pdf = await PDFDocument.create();
  const scan = await pdf.embedPng(await readFile(`${dir}/scan-lossless.png`));
  pdf.addPage([595.28, 841.89]).drawImage(scan, { x: 0, y: 0, width: 595.28, height: 841.89 });
  await writeFile(`${dir}/scan-lossless.pdf`, await pdf.save());
}

// PDF editing fixtures: a filled form with annotations, rotated and offset pages, a long document.
{
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const formPage = pdf.addPage([595.28, 841.89]);
  formPage.drawText('FORM PAGE', { x: 50, y: 790, size: 14, font });
  const form = pdf.getForm();
  const name = form.createTextField('name');
  name.setText('Filled by hand');
  name.addToPage(formPage, { x: 50, y: 700, width: 250, height: 30 });
  const agree = form.createCheckBox('agree');
  agree.addToPage(formPage, { x: 50, y: 640, width: 20, height: 20 });
  agree.check();
  const city = form.createDropdown('city');
  city.addOptions(['Hyderabad', 'Pune']);
  city.select('Pune');
  city.addToPage(formPage, { x: 50, y: 580, width: 150, height: 25 });
  const notePage = pdf.addPage([595.28, 841.89]);
  notePage.drawText('NOTE PAGE', { x: 50, y: 790, size: 14, font });
  const appearance = (text, color) => pdf.context.register(pdf.context.flateStream(
    `q ${color} rg 0 0 200 40 re f Q BT /F1 12 Tf 0 0 0 rg 10 14 Td (${text}) Tj ET`,
    { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 200, 40], Resources: { Font: { F1: font.ref } } },
  ));
  const annots = [
    pdf.context.obj({ Type: 'Annot', Subtype: 'Square', Rect: [50, 600, 250, 640], F: 4, AP: { N: appearance('STAMPED NOTE', '1 0.8 0.8') } }),
    pdf.context.obj({ Type: 'Annot', Subtype: 'Square', Rect: [50, 500, 250, 540], F: 2, AP: { N: appearance('HIDDEN NOTE', '0.8 0.8 1') } }),
    pdf.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [50, 400, 250, 420], Border: [0, 0, 0], A: { S: 'URI', URI: PDFString.of('https://example.com/') } }),
  ];
  notePage.node.set(PDFName.of('Annots'), pdf.context.obj(annots.map(a => pdf.context.register(a))));
  await writeFile(`${dir}/form.pdf`, await pdf.save());
}
{
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const rotated = pdf.addPage([595.28, 841.89]);
  rotated.setRotation(degrees(90));
  rotated.drawText('ROTATED PAGE', { x: 50, y: 400, size: 24, font });
  pdf.addPage([841.89, 595.28]).drawText('LANDSCAPE PAGE', { x: 50, y: 300, size: 24, font });
  const offset = pdf.addPage([400, 600]);
  offset.setMediaBox(100, 100, 400, 600);
  offset.drawText('OFFSET PAGE', { x: 150, y: 400, size: 24, font });
  await writeFile(`${dir}/rotated.pdf`, await pdf.save());
}
{
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (let index = 0; index < 120; index += 1) pdf.addPage([612, 792]).drawText(`LONG PAGE ${index + 1}`, { x: 50, y: 700, size: 18, font });
  await writeFile(`${dir}/long.pdf`, await pdf.save());
}
// Images for Image to PDF and signatures: a phone photo stored sideways with EXIF orientation 6, transparency, WebP and AVIF.
{
  const canvas = createCanvas(400, 200);
  const context = canvas.getContext('2d');
  context.fillStyle = '#ff0000';
  context.fillRect(0, 0, 200, 200);
  context.fillStyle = '#0000ff';
  context.fillRect(200, 0, 200, 200);
  const jpeg = canvas.toBuffer('image/jpeg');
  // APP1 Exif segment with one IFD entry: Orientation (0x0112) = 6, "rotate 90 degrees clockwise to display".
  const tiff = Buffer.from([0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0]);
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, (payload.length + 2) >> 8, (payload.length + 2) & 0xff]), payload]);
  await writeFile(`${dir}/photo-exif6.jpg`, Buffer.concat([jpeg.subarray(0, 2), app1, jpeg.subarray(2)]));
}
{
  const canvas = createCanvas(300, 200);
  const context = canvas.getContext('2d');
  context.fillStyle = '#000000';
  context.fillRect(100, 50, 100, 100);
  await writeFile(`${dir}/transparent.png`, canvas.toBuffer('image/png'));
  const photo = createCanvas(320, 240);
  const photoContext = photo.getContext('2d');
  photoContext.fillStyle = '#2f7d32';
  photoContext.fillRect(0, 0, 320, 240);
  photoContext.fillStyle = '#ffeb3b';
  photoContext.fillRect(80, 60, 160, 120);
  await writeFile(`${dir}/photo.webp`, photo.toBuffer('image/webp'));
  await writeFile(`${dir}/photo.avif`, photo.toBuffer('image/avif'));
  const signature = createCanvas(300, 100);
  const signatureContext = signature.getContext('2d');
  signatureContext.strokeStyle = '#102a6b';
  signatureContext.lineWidth = 6;
  signatureContext.beginPath();
  signatureContext.moveTo(20, 70);
  signatureContext.bezierCurveTo(80, 0, 120, 100, 180, 40);
  signatureContext.lineTo(280, 60);
  signatureContext.stroke();
  await writeFile(`${dir}/signature.png`, signature.toBuffer('image/png'));
}

const expected = [
  'ai-doc.txt', 'ai-mask.png', 'ai-src.png', 'corrupted.pdf', 'empty.pdf', 'evil.zip',
  'one.pdf', 'private-audio.wav', 'private-video.mp4', 'sample.csv', 'sample.docx',
  'sample.txt', 'sample.xlsx', 'sample.zip', 'scan-lossless.pdf', 'scan-lossless.png', 'scan.jpg', 'scan.pdf', 'two.pdf', '私密-image.png',
  'form.pdf', 'rotated.pdf', 'long.pdf', 'photo-exif6.jpg', 'transparent.png', 'photo.webp', 'photo.avif', 'signature.png',
];
expected.push(...await (await import('./fixtures-qpdf.mjs')).writeQpdfFixtures(dir));
for (const name of expected) {
  const file = await import('node:fs/promises').then(({ stat }) => stat(`${dir}/${name}`));
  if (!file.size && name !== 'empty.pdf') throw new Error(`Fixture ${name} was generated empty.`);
}
console.log(`Generated ${expected.length} browser-test fixtures.`);
