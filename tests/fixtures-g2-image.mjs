// Fixtures for tests/qa-g2-image.spec.ts. Everything here is deterministic: no clock, no Math.random.
import { createCanvas } from '@napi-rs/canvas';
import { mkdir, writeFile } from 'node:fs/promises';

const dir = 'tests/fixtures/g2';
await mkdir(dir, { recursive: true });

/** Small seeded generator so "noise" is the same on every run. */
function seeded(seed) {
  let state = seed >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}

// 400x300 image in four flat colours: red top-left, green top-right, blue bottom-left, yellow bottom-right.
// Crop, rotate and flip are checked by reading which colour ends up where.
function quadrants() {
  const canvas = createCanvas(400, 300);
  const ctx = canvas.getContext('2d');
  for (const [x, y, colour] of [[0, 0, '#ff0000'], [200, 0, '#00ff00'], [0, 150, '#0000ff'], [200, 150, '#ffff00']]) {
    ctx.fillStyle = colour;
    ctx.fillRect(x, y, 200, 150);
  }
  return canvas;
}
await writeFile(`${dir}/quadrants.png`, quadrants().toBuffer('image/png'));
await writeFile(`${dir}/quadrants.webp`, quadrants().toBuffer('image/webp', 100));
await writeFile(`${dir}/quadrants.avif`, quadrants().toBuffer('image/avif', { quality: 100 }));

// 24-bit BMP written by hand, 4x2: top row red, bottom row blue.
{
  const width = 4, height = 2, rowSize = Math.ceil(width * 3 / 4) * 4;
  const bmp = Buffer.alloc(54 + rowSize * height);
  bmp.write('BM'); bmp.writeUInt32LE(bmp.length, 2); bmp.writeUInt32LE(54, 10);
  bmp.writeUInt32LE(40, 14); bmp.writeInt32LE(width, 18); bmp.writeInt32LE(height, 22);
  bmp.writeUInt16LE(1, 26); bmp.writeUInt16LE(24, 28); bmp.writeUInt32LE(rowSize * height, 34);
  for (let x = 0; x < width; x += 1) {
    bmp.set([255, 0, 0], 54 + x * 3); // bottom row first, stored as B G R: blue
    bmp.set([0, 0, 255], 54 + rowSize + x * 3); // top row: red
  }
  await writeFile(`${dir}/tiny.bmp`, bmp);
}

// 1x1 GIF.
await writeFile(`${dir}/tiny.gif`, Buffer.from('R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==', 'base64'));

// 200x200 PNG that is fully transparent except for an opaque red square in the middle.
{
  const canvas = createCanvas(200, 200);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ff0000';
  ctx.fillRect(50, 50, 100, 100);
  await writeFile(`${dir}/transparent.png`, canvas.toBuffer('image/png'));
}

// 1600x1200 "photo": gradients plus fine noise, so JPEG size reacts to quality the way a real photo does.
function photo(width, height) {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(width, height);
  const random = seeded(20261210);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const i = (y * width + x) * 4, noise = (random() - 0.5) * 60;
    image.data[i] = Math.max(0, Math.min(255, 255 * x / width + noise));
    image.data[i + 1] = Math.max(0, Math.min(255, 255 * y / height + noise));
    image.data[i + 2] = Math.max(0, Math.min(255, 128 + 100 * Math.sin((x + y) / 40) + noise));
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** A complete EXIF APP1 segment (little-endian TIFF) with camera, date, orientation and GPS tags. */
function exifSegment({ orientation }) {
  const ascii = text => Buffer.from(text + '\0', 'latin1');
  const rationals = pairs => { const b = Buffer.alloc(pairs.length * 8); pairs.forEach(([n, d], i) => { b.writeUInt32LE(n, i * 8); b.writeUInt32LE(d, i * 8 + 4); }); return b; };
  // Each entry: [tag, type, count, data]. Types: 2 ascii, 3 short, 4 long, 5 rational.
  const ifd0 = [[0x010f, 2, 0, ascii('OhMyCam')], [0x0110, 2, 0, ascii('QA-1000')], [0x0112, 3, 1, orientation], [0x0131, 2, 0, ascii('FixtureWriter 1.0')], [0x8769, 4, 1, 'EXIF'], [0x8825, 4, 1, 'GPS']];
  const exif = [[0x9003, 2, 0, ascii('2024:03:15 10:20:30')], [0x8827, 3, 1, 200]];
  const gps = [[0x0001, 2, 0, ascii('N')], [0x0002, 5, 3, rationals([[17, 1], [23, 1], [6, 1]])], [0x0003, 2, 0, ascii('E')], [0x0004, 5, 3, rationals([[78, 1], [29, 1], [12, 1]])]];
  const sizeOf = entries => 2 + entries.length * 12 + 4;
  const offsets = { IFD0: 8 };
  offsets.EXIF = offsets.IFD0 + sizeOf(ifd0);
  offsets.GPS = offsets.EXIF + sizeOf(exif);
  let dataOffset = offsets.GPS + sizeOf(gps);
  const blobs = [];
  const write = entries => {
    const out = Buffer.alloc(sizeOf(entries));
    out.writeUInt16LE(entries.length, 0);
    entries.forEach(([tag, type, count, data], index) => {
      const at = 2 + index * 12;
      out.writeUInt16LE(tag, at); out.writeUInt16LE(type, at + 2);
      if (typeof data === 'string') { out.writeUInt32LE(1, at + 4); out.writeUInt32LE(offsets[data], at + 8); return; }
      if (typeof data === 'number') { out.writeUInt32LE(count, at + 4); if (type === 3) out.writeUInt16LE(data, at + 8); else out.writeUInt32LE(data, at + 8); return; }
      out.writeUInt32LE(type === 2 ? data.length : count, at + 4);
      if (data.length <= 4) { data.copy(out, at + 8); return; }
      out.writeUInt32LE(dataOffset, at + 8);
      const padded = data.length % 2 ? Buffer.concat([data, Buffer.alloc(1)]) : data;
      blobs.push(padded); dataOffset += padded.length;
    });
    return out;
  };
  const header = Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00]);
  const tiff = Buffer.concat([header, write(ifd0), write(exif), write(gps), ...blobs]);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const marker = Buffer.alloc(4);
  marker.writeUInt16BE(0xffe1, 0); marker.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([marker, body]);
}
const withExif = (jpeg, options) => Buffer.concat([jpeg.subarray(0, 2), exifSegment(options), jpeg.subarray(2)]);

const photoJpeg = photo(1600, 1200).toBuffer('image/jpeg', 92);
await writeFile(`${dir}/photo.jpg`, photoJpeg);
await writeFile(`${dir}/photo-exif.jpg`, withExif(photoJpeg, { orientation: 1 }));
// Stored 400x300 with orientation 6 (rotate 90 degrees clockwise to display), so it displays as 300x400.
await writeFile(`${dir}/rotated-exif.jpg`, withExif(quadrants().toBuffer('image/jpeg', 95), { orientation: 6 }));

// Subject on a background for background removal: a shaded ball in the middle of a soft blue backdrop.
{
  const size = 512;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const sky = ctx.createLinearGradient(0, 0, 0, size);
  sky.addColorStop(0, '#bcd9f2'); sky.addColorStop(1, '#e9f1f7');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, size, size);
  const ball = ctx.createRadialGradient(220, 210, 20, 256, 256, 150);
  ball.addColorStop(0, '#ff9a6b'); ball.addColorStop(1, '#b3250f');
  ctx.fillStyle = ball; ctx.beginPath(); ctx.arc(256, 256, 150, 0, Math.PI * 2); ctx.fill();
  await writeFile(`${dir}/subject.png`, canvas.toBuffer('image/png'));
  await writeFile(`${dir}/subject.jpg`, canvas.toBuffer('image/jpeg', 92));
}

// Wrong inputs.
await writeFile(`${dir}/not-an-image.png`, 'This is plain text with a .png name.\n');
await writeFile(`${dir}/truncated.jpg`, Buffer.concat([photoJpeg.subarray(0, 300), Buffer.alloc(200, 7)]));
await writeFile(`${dir}/empty.png`, Buffer.alloc(0));
// A valid little-endian TIFF header with an empty directory. Chromium cannot decode TIFF.
await writeFile(`${dir}/unsupported.tiff`, Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]));
