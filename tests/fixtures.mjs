import { createCanvas } from '@napi-rs/canvas';
import { zipSync, strToU8, unzipSync } from 'fflate';
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFString, StandardFonts, TextRenderingMode, degrees, popGraphicsState, pushGraphicsState, setTextRenderingMode } from 'pdf-lib';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';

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
// The same scan with an invisible OCR text layer, the way OCR tools leave it.
{
  const pdf = await PDFDocument.create();
  const scan = await pdf.embedPng(await readFile(`${dir}/scan-lossless.png`));
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([595.28, 841.89]);
  page.drawImage(scan, { x: 0, y: 0, width: 595.28, height: 841.89 });
  page.pushOperators(pushGraphicsState(), setTextRenderingMode(TextRenderingMode.Invisible));
  page.drawText('OCR LAYER TEXT', { x: 60, y: 700, size: 24, font });
  page.pushOperators(popGraphicsState());
  await writeFile(`${dir}/ocr-layer.pdf`, await pdf.save());
}

// c3-pdf-read fixtures: OCR scans, a PDF holding several kinds of embedded image, mixed page shapes, a compare pair and an encrypted PDF.
{
  const textImage = (lines, width = 1400, height = 120 + lines.length * 110) => {
    const canvas = createCanvas(width, height);
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.fillStyle = '#111111';
    context.font = 'bold 72px Arial';
    lines.forEach((line, index) => context.fillText(line, 60, 130 + index * 110));
    return canvas.toBuffer('image/png');
  };
  await writeFile(`${dir}/ocr-text.png`, textImage(['INVOICE NUMBER 4821', 'Thank you for your order']));
  await writeFile(`${dir}/ocr-french.png`, textImage(['Le château est très élégant', 'Où est la forêt?']));
  await writeFile(`${dir}/ocr-spanish.png`, textImage(['El niño come piña', 'Mañana será otro día']));
  {
    const { loadImage } = await import('@napi-rs/canvas');
    const upright = await loadImage(textImage(['WEBP RECEIPT 77']));
    const webp = createCanvas(upright.width, upright.height);
    webp.getContext('2d').drawImage(upright, 0, 0);
    await writeFile(`${dir}/ocr-text.webp`, webp.toBuffer('image/webp'));
    // A phone photo stored sideways with EXIF orientation 6 (turn 90 degrees clockwise to view).
    const display = await loadImage(textImage(['PHONE PHOTO 3150']));
    const stored = createCanvas(display.height, display.width);
    const storedContext = stored.getContext('2d');
    storedContext.translate(0, display.width);
    storedContext.rotate(-Math.PI / 2);
    storedContext.drawImage(display, 0, 0);
    const jpeg = stored.toBuffer('image/jpeg', 92);
    const tiff = Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x12, 0x01, 0x03, 0x00, 0x01, 0x00, 0x00, 0x00, 0x06, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
    const exif = Buffer.concat([Buffer.from([0xff, 0xe1]), Buffer.from([0, 2 + 6 + tiff.length]), Buffer.from('Exif\0\0', 'latin1'), tiff]);
    await writeFile(`${dir}/ocr-photo-rotated.jpg`, Buffer.concat([jpeg.subarray(0, 2), exif, jpeg.subarray(2)]));
  }
  // An image-only scan: two pages, no selectable text at all.
  const scan = await PDFDocument.create();
  for (const lines of [['FIRST SCANNED PAGE', 'Total due 1250'], ['SECOND SCANNED PAGE', 'Signed and dated']]) {
    const image = await scan.embedPng(textImage(lines, 1240, 1754));
    scan.addPage([595.28, 841.89]).drawImage(image, { x: 0, y: 0, width: 595.28, height: 841.89 });
  }
  await writeFile(`${dir}/ocr-scan.pdf`, await scan.save());

  // Several kinds of embedded image: an RGB JPEG used on two pages, a PNG with transparency and a grayscale PNG.
  const photoCanvas = createCanvas(320, 200);
  const photoContext = photoCanvas.getContext('2d');
  const gradient = photoContext.createLinearGradient(0, 0, 320, 200);
  gradient.addColorStop(0, '#d9482b');
  gradient.addColorStop(1, '#2b6fd9');
  photoContext.fillStyle = gradient;
  photoContext.fillRect(0, 0, 320, 200);
  const photo = photoCanvas.toBuffer('image/jpeg', 90);
  await writeFile(`${dir}/embedded-photo.jpg`, photo);
  const alphaCanvas = createCanvas(96, 64);
  const alphaContext = alphaCanvas.getContext('2d');
  alphaContext.fillStyle = 'rgba(30, 160, 60, 1)';
  alphaContext.beginPath();
  alphaContext.arc(48, 32, 28, 0, Math.PI * 2);
  alphaContext.fill();
  await writeFile(`${dir}/embedded-alpha.png`, alphaCanvas.toBuffer('image/png'));
  execFileSync('ffmpeg', [
    '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', 'testsrc2=size=120x80:rate=1', '-frames:v', '1', '-pix_fmt', 'gray', '-y', `${dir}/embedded-gray.png`,
  ]);
  const images = await PDFDocument.create();
  const jpg = await images.embedJpg(photo);
  const alpha = await images.embedPng(await readFile(`${dir}/embedded-alpha.png`));
  const gray = await images.embedPng(await readFile(`${dir}/embedded-gray.png`));
  const first = images.addPage([595.28, 841.89]);
  first.drawImage(jpg, { x: 40, y: 560, width: 320, height: 200 });
  first.drawImage(alpha, { x: 400, y: 600, width: 96, height: 64 });
  first.drawImage(gray, { x: 40, y: 400, width: 120, height: 80 });
  const second = images.addPage([841.89, 595.28]);
  second.drawImage(jpg, { x: 40, y: 300, width: 160, height: 100 });
  images.addPage([595.28, 841.89]).drawText('A page with text and no images', { x: 40, y: 700, size: 14 });
  await writeFile(`${dir}/images.pdf`, await images.save());

  // Portrait, landscape and a page with /Rotate 90, with several lines of text, accents included.
  const mixed = await PDFDocument.create();
  const font = await mixed.embedFont(StandardFonts.Helvetica);
  const portrait = mixed.addPage([595.28, 841.89]);
  portrait.drawText('Line one of the portrait page\nLine two has café and naïve\nLine three ends here', { x: 50, y: 780, size: 16, font, lineHeight: 24 });
  mixed.addPage([841.89, 595.28]).drawText('LANDSCAPE PAGE TEXT', { x: 50, y: 520, size: 16, font });
  const rotated = mixed.addPage([595.28, 841.89]);
  rotated.drawText('ROTATED PAGE TEXT', { x: 50, y: 780, size: 16, font });
  rotated.setRotation(degrees(90));
  const mixedBytes = await mixed.save();
  await writeFile(`${dir}/mixed.pdf`, mixedBytes);
  await writeFile(`${dir}/résumé ünïcode.pdf`, mixedBytes);

  // Two versions of a document: page 1 changes one word, page 2 is the same, B has an extra page.
  for (const [name, word, extra] of [['compare-a', 'approved', false], ['compare-b', 'rejected', true]]) {
    const doc = await PDFDocument.create();
    const helvetica = await doc.embedFont(StandardFonts.Helvetica);
    doc.addPage([595.28, 841.89]).drawText(`The budget was ${word} on Monday`, { x: 50, y: 700, size: 24, font: helvetica });
    doc.addPage([595.28, 841.89]).drawText('This page is identical', { x: 50, y: 700, size: 24, font: helvetica });
    if (extra) doc.addPage([595.28, 841.89]).drawText('Appendix only in B', { x: 50, y: 700, size: 24, font: helvetica });
    await writeFile(`${dir}/${name}.pdf`, await doc.save());
  }

  // RC4 128-bit (standard security handler revision 3) with user password "secret".
  const rc4 = (key, data) => {
    const s = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 0, j = 0; i < 256; i += 1) { j = (j + s[i] + key[i % key.length]) & 255; [s[i], s[j]] = [s[j], s[i]]; }
    const out = new Uint8Array(data.length);
    for (let n = 0, i = 0, j = 0; n < data.length; n += 1) { i = (i + 1) & 255; j = (j + s[i]) & 255; [s[i], s[j]] = [s[j], s[i]]; out[n] = data[n] ^ s[(s[i] + s[j]) & 255]; }
    return out;
  };
  const md5 = (...parts) => createHash('md5').update(Buffer.concat(parts.map(part => Buffer.from(part)))).digest();
  const pad = Buffer.from('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A', 'hex');
  const padded = password => Buffer.concat([Buffer.from(password, 'latin1'), pad]).subarray(0, 32);
  const id = createHash('md5').update('ohmyfiles-encrypted-fixture').digest();
  const permissions = -4;
  const permissionBytes = Buffer.alloc(4);
  permissionBytes.writeInt32LE(permissions);
  let ownerKey = md5(padded('owner-secret'));
  for (let i = 0; i < 50; i += 1) ownerKey = md5(ownerKey);
  let owner = Buffer.from(padded('secret'));
  for (let i = 0; i < 20; i += 1) owner = Buffer.from(rc4(ownerKey.map(byte => byte ^ i), owner));
  let fileKey = md5(padded('secret'), owner, permissionBytes, id);
  for (let i = 0; i < 50; i += 1) fileKey = md5(fileKey);
  let user = md5(pad, id);
  for (let i = 0; i < 20; i += 1) user = Buffer.from(rc4(fileKey.map(byte => byte ^ i), user));
  user = Buffer.concat([user, Buffer.alloc(16)]);
  const plain = await PDFDocument.create();
  plain.addPage([300, 200]).drawText('ENCRYPTED_FIXTURE', { x: 30, y: 100, size: 12 });
  const locked = await PDFDocument.load(await plain.save({ useObjectStreams: false }));
  for (const [ref, object] of locked.context.enumerateIndirectObjects()) {
    const objectKey = md5(fileKey, Buffer.from([ref.objectNumber & 255, (ref.objectNumber >> 8) & 255, (ref.objectNumber >> 16) & 255, ref.generationNumber & 255, (ref.generationNumber >> 8) & 255])).subarray(0, 16);
    const encryptValue = value => {
      if (value instanceof PDFString || value instanceof PDFHexString) return PDFHexString.of(Buffer.from(rc4(objectKey, value.asBytes())).toString('hex'));
      if (value instanceof PDFDict) { for (const [key, inner] of value.entries()) value.set(key, encryptValue(inner)); return value; }
      if (value instanceof PDFArray) { for (let i = 0; i < value.size(); i += 1) value.set(i, encryptValue(value.get(i))); return value; }
      return value;
    };
    if (object instanceof PDFRawStream) { object.contents = rc4(objectKey, object.contents); encryptValue(object.dict); } else encryptValue(object);
  }
  locked.context.trailerInfo.Encrypt = locked.context.register(locked.context.obj({
    Filter: 'Standard', V: 2, R: 3, Length: 128, P: permissions,
    O: PDFHexString.of(owner.toString('hex')), U: PDFHexString.of(user.toString('hex')),
  }));
  locked.context.trailerInfo.ID = locked.context.obj([PDFHexString.of(id.toString('hex')), PDFHexString.of(id.toString('hex'))]);
  await writeFile(`${dir}/encrypted.pdf`, await locked.save({ useObjectStreams: false, updateFieldAppearances: false }));

  for (const name of ['ocr-text.png', 'ocr-french.png', 'ocr-spanish.png', 'ocr-text.webp', 'ocr-photo-rotated.jpg', 'ocr-scan.pdf', 'embedded-photo.jpg', 'embedded-alpha.png', 'embedded-gray.png', 'images.pdf', 'mixed.pdf', 'résumé ünïcode.pdf', 'compare-a.pdf', 'compare-b.pdf', 'encrypted.pdf']) {
    if (!(await readFile(`${dir}/${name}`)).length) throw new Error(`Fixture ${name} was generated empty.`);
  }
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
// Annotations a viewer draws itself because they carry no appearance stream: a sticky note, and a highlight.
for (const [file, annot] of [
  ['sticky-note.pdf', { Type: 'Annot', Subtype: 'Text', Rect: [400, 700, 420, 720], C: [1, 0.85, 0.2], Contents: PDFString.of('Please sign here'), Name: 'Comment', F: 4 }],
  ['highlight-no-appearance.pdf', { Type: 'Annot', Subtype: 'Highlight', Rect: [48, 696, 220, 720], C: [1, 1, 0], QuadPoints: [48, 720, 220, 720, 48, 696, 220, 696], F: 4 }],
]) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([595.28, 841.89]);
  page.drawText('REVIEWED PAGE', { x: 50, y: 700, size: 24, font });
  page.node.set(PDFName.of('Annots'), pdf.context.obj([pdf.context.register(pdf.context.obj(annot))]));
  await writeFile(`${dir}/${file}`, await pdf.save());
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
// Video, audio and GIF clips for tests/qa-c4-video.spec.ts.
await import('./fixtures-video.mjs');

// Audio fixtures: every signal has a known pitch, level, length and channel count so tests can measure the output.
const ff = (...args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
// A sweep that rises from 200 Hz to 1400 Hz, so a trimmed or reversed copy is recognisable by its pitch.
ff('-f', 'lavfi', '-i', "aevalsrc='0.5*sin(2*PI*(200*t+150*t*t))':d=4:s=44100", `${dir}/audio-chirp.wav`);
ff('-i', `${dir}/audio-chirp.wav`, '-c', 'copy', `${dir}/音频-é.wav`);
// Quiet 48 kHz stereo: 440 Hz left, 880 Hz right, peaking near -39 dBFS.
ff('-f', 'lavfi', '-i', 'sine=frequency=440:duration=6:sample_rate=48000', '-f', 'lavfi', '-i', 'sine=frequency=880:duration=6:sample_rate=48000', '-filter_complex', '[0][1]join=inputs=2:channel_layout=stereo,volume=0.1', `${dir}/audio-stereo-quiet.wav`);
for (const [name, codec] of [['audio-tone.mp3', ['-c:a', 'libmp3lame', '-b:a', '128k']], ['audio-tone.m4a', ['-c:a', 'aac']], ['audio-tone.ogg', ['-c:a', 'libopus']], ['audio-tone.flac', []]]) ff('-i', `${dir}/private-audio.wav`, '-t', '4', ...codec, `${dir}/${name}`);
ff('-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=24', '-t', '2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', `${dir}/video-silent.mp4`);
ff('-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=24', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3:sample_rate=48000', '-t', '3', '-c:v', 'libvpx-vp9', '-c:a', 'libopus', '-ac', '2', `${dir}/video-opus.webm`);
await writeFile(`${dir}/audio-bad.wav`, 'RIFF\x24\x00\x00\x00WAVEthis is not audio data at all');
// Real speech for transcription. macOS ships a speech synthesizer; elsewhere espeak-ng does the same job.
{
  const sentence = 'The quick brown fox jumps over the lazy dog. Private files stay on this device.';
  if (process.platform === 'darwin') execFileSync('say', ['-v', 'Samantha', '-o', `${dir}/speech.aiff`, sentence]);
  else execFileSync('espeak-ng', ['-w', `${dir}/speech.aiff`, sentence]);
  ff('-i', `${dir}/speech.aiff`, '-ar', '16000', '-ac', '1', `${dir}/speech.wav`);
  ff('-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=24', '-i', `${dir}/speech.wav`, '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', `${dir}/speech-video.mp4`);
  // ADPCM is a WAV flavour browsers do not decode, so it exercises the FFmpeg fallback.
  ff('-i', `${dir}/speech.wav`, '-c:a', 'adpcm_ms', `${dir}/speech-adpcm.wav`);
  // Speech in other languages, for language detection. These need macOS voices that are not installed on every
  // machine, so a missing voice only leaves its fixture out and the tests that use it are skipped.
  const foreign = {
    es: ['Mónica', 'Esta mañana hacía muy buen tiempo, así que fuimos caminando al mercado y compramos pan fresco, manzanas y un poco de queso. Después de comer, mi hermana llamó para decir que el tren llegaría tarde. Esperamos en la estación casi una hora hasta que por fin llegó.'],
    de: ['Anna', 'Heute Morgen war das Wetter sehr schön, deshalb sind wir zu Fuß zum Markt gegangen und haben frisches Brot, Äpfel und etwas Käse gekauft. Nach dem Mittagessen rief meine Schwester an und sagte, dass der Zug später ankommen würde. Wir warteten fast eine Stunde am Bahnhof, bis er endlich kam.'],
    hi: ['Lekha', 'आज सुबह मौसम बहुत अच्छा था, इसलिए हम पैदल बाज़ार गए और ताज़ी रोटी, सेब और थोड़ा पनीर खरीदा। दोपहर के खाने के बाद मेरी बहन ने फ़ोन करके बताया कि ट्रेन देर से आएगी। हमने स्टेशन पर लगभग एक घंटा इंतज़ार किया, तब जाकर ट्रेन आई।'],
  };
  for (const [code, [voice, text]] of Object.entries(foreign)) {
    await rm(`${dir}/speech-${code}.wav`, { force: true });
    if (process.platform !== 'darwin') continue;
    try { execFileSync('say', ['-v', voice, '-o', `${dir}/speech-${code}.aiff`, text], { stdio: 'pipe' }); } catch { continue; }
    ff('-i', `${dir}/speech-${code}.aiff`, '-ar', '16000', '-ac', '1', `${dir}/speech-${code}.wav`);
    await rm(`${dir}/speech-${code}.aiff`, { force: true });
  }
}

const expected = [
  'ai-doc.txt', 'ai-mask.png', 'ai-src.png', 'corrupted.pdf', 'empty.pdf', 'evil.zip',
  'one.pdf', 'private-audio.wav', 'private-video.mp4', 'sample.csv', 'sample.docx',
  'sample.txt', 'sample.xlsx', 'sample.zip', 'scan-lossless.pdf', 'scan-lossless.png', 'scan.jpg', 'scan.pdf', 'two.pdf', '私密-image.png',
  'form.pdf', 'rotated.pdf', 'long.pdf', 'ocr-layer.pdf', 'sticky-note.pdf', 'highlight-no-appearance.pdf', 'photo-exif6.jpg', 'transparent.png', 'photo.webp', 'photo.avif', 'signature.png',
  'audio-bad.wav', 'audio-chirp.wav', 'audio-stereo-quiet.wav', 'audio-tone.flac', 'audio-tone.m4a', 'audio-tone.mp3', 'audio-tone.ogg', 'speech-adpcm.wav', 'speech-video.mp4', 'speech.wav', 'video-opus.webm', 'video-silent.mp4', '音频-é.wav',
];
expected.push(...await (await import('./fixtures-qpdf.mjs')).writeQpdfFixtures(dir));
for (const name of expected) {
  const file = await import('node:fs/promises').then(({ stat }) => stat(`${dir}/${name}`));
  if (!file.size && name !== 'empty.pdf') throw new Error(`Fixture ${name} was generated empty.`);
}
console.log(`Generated ${expected.length} browser-test fixtures.`);
await import('./fixtures-g4-docs-dev.mjs');

await import('./fixtures-g2-image.mjs');
