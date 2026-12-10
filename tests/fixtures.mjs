import { createCanvas } from '@napi-rs/canvas';
import { zipSync, strToU8, unzipSync } from 'fflate';
import { PDFDocument, StandardFonts } from 'pdf-lib';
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
}

const expected = [
  'ai-doc.txt', 'ai-mask.png', 'ai-src.png', 'corrupted.pdf', 'empty.pdf', 'evil.zip',
  'one.pdf', 'private-audio.wav', 'private-video.mp4', 'sample.csv', 'sample.docx',
  'sample.txt', 'sample.xlsx', 'sample.zip', 'scan-lossless.pdf', 'scan-lossless.png', 'scan.jpg', 'scan.pdf', 'two.pdf', '私密-image.png',
  'audio-bad.wav', 'audio-chirp.wav', 'audio-stereo-quiet.wav', 'audio-tone.flac', 'audio-tone.m4a', 'audio-tone.mp3', 'audio-tone.ogg', 'speech-adpcm.wav', 'speech-video.mp4', 'speech.wav', 'video-opus.webm', 'video-silent.mp4', '音频-é.wav',
];
for (const name of expected) {
  const file = await import('node:fs/promises').then(({ stat }) => stat(`${dir}/${name}`));
  if (!file.size && name !== 'empty.pdf') throw new Error(`Fixture ${name} was generated empty.`);
}
console.log(`Generated ${expected.length} browser-test fixtures.`);
