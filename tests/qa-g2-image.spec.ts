// Feature QA for the image slice: compress, resize, convert, remove metadata, batch, form photo,
// EXIF report, crop, background removal and the custom recipe builder.
// Every test drives the real UI and checks the real output bytes. Fixtures come from tests/fixtures-g2-image.mjs.
import { test, expect, type Page } from '@playwright/test';
import exifr from 'exifr';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { crc32 } from 'node:zlib';

const ORIGIN = process.env.BASE_URL || 'http://localhost:4173';
const g2 = (name: string) => path.resolve('tests/fixtures/g2', name);
const fixture = (name: string) => path.resolve('tests/fixtures', name);

// Console errors, warnings and page errors seen during a test. Any entry fails the test.
let problems: string[] = [];
test.beforeEach(async ({ context, page }) => {
  // Same no-network guard as tests/tools.spec.ts: only same-origin GET requests without a query string.
  await context.route('**/*', async route => {
    const r = route.request(); const url = new URL(r.url());
    if (url.protocol === 'http:' || url.protocol === 'https:') { expect(url.origin).toBe(ORIGIN); expect(r.method()).toBe('GET'); expect(r.postData()).toBeNull(); expect(url.search).toBe(''); }
    await route.continue();
  });
  problems = [];
  page.on('console', message => { if (message.type() === 'error' || message.type() === 'warning') problems.push(`${message.type()}: ${message.text()}`); });
  page.on('pageerror', error => problems.push(`pageerror: ${error.message}`));
});
test.afterEach(() => { expect(problems).toEqual([]); });

async function open(page: Page, slug: string, files: string | string[]) {
  await page.goto('/' + slug);
  await page.getByLabel('Select files', { exact: true }).setInputFiles(files);
  await expect(page.locator('.state-label')).toHaveText('ready');
}
async function run(page: Page, button: string, timeout = 60_000) {
  await page.getByRole('button', { name: button, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible({ timeout });
}
async function download(page: Page, index = 0) {
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download', exact: true }).nth(index).click();
  const file = await event;
  return { name: file.suggestedFilename(), bytes: await readFile((await file.path())!) };
}
/** Runs the tool and returns its first output. */
async function output(page: Page, button: string, timeout?: number) { await run(page, button, timeout); return download(page); }
async function again(page: Page, files: string | string[]) {
  await page.getByRole('button', { name: 'Process another' }).click();
  await page.getByLabel('Select files', { exact: true }).setInputFiles(files);
  await expect(page.locator('.state-label')).toHaveText('ready');
}
function kind(bytes: Buffer) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (bytes[0] === 0x89 && bytes.toString('latin1', 1, 4) === 'PNG') return 'png';
  if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return 'unknown';
}
type Rgba = [number, number, number, number];
/** Decodes image bytes in the browser and reads the pixel size plus the colour at the given points. */
async function decode(page: Page, bytes: Buffer, points: [number, number][] = []) {
  return page.evaluate(async ({ base64, points }) => {
    const raw = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([raw]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bitmap, 0, 0);
    return { width: bitmap.width, height: bitmap.height, colours: points.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data)) };
  }, { base64: bytes.toString('base64'), points }) as Promise<{ width: number; height: number; colours: Rgba[] }>;
}
const RED: Rgba = [255, 0, 0, 255], GREEN: Rgba = [0, 255, 0, 255], BLUE: Rgba = [0, 0, 255, 255], YELLOW: Rgba = [255, 255, 0, 255];
/** Lossy formats shift colours slightly. */
function near(actual: Rgba, expected: Rgba, tolerance = 12) { actual.forEach((value, i) => expect(Math.abs(value - expected[i]), `${actual} vs ${expected}`).toBeLessThanOrEqual(tolerance)); }
/** The colours in the four corners of an image: top-left, top-right, bottom-left, bottom-right. */
async function corners(page: Page, bytes: Buffer) {
  const { width, height } = await decode(page, bytes);
  const result = await decode(page, bytes, [[4, 4], [width - 5, 4], [4, height - 5], [width - 5, height - 5]]);
  return { width, height, tl: result.colours[0], tr: result.colours[1], bl: result.colours[2], br: result.colours[3] };
}
/** A fingerprint of every decoded pixel, to prove that two files show exactly the same picture. */
async function pixelHash(page: Page, bytes: Buffer) {
  return page.evaluate(async base64 => {
    const raw = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([raw]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bitmap, 0, 0);
    const digest = await crypto.subtle.digest('SHA-256', ctx.getImageData(0, 0, bitmap.width, bitmap.height).data);
    return `${bitmap.width}x${bitmap.height}:` + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  }, bytes.toString('base64'));
}
/** The text under a result's file name: its size and, when there is one, a remark such as "original kept". */
const resultNote = (page: Page, index = 0) => page.locator('.output-file small').nth(index);
type Upload = { name: string; mimeType: string; buffer: Buffer };
async function openBytes(page: Page, slug: string, file: Upload) {
  await page.goto('/' + slug);
  await page.getByLabel('Select files', { exact: true }).setInputFiles(file);
  await expect(page.locator('.state-label')).toHaveText('ready');
}
/** One JPEG segment: marker byte, two length bytes, then the payload. */
function jpegSegment(marker: number, payload: Buffer | string) {
  const body = Buffer.isBuffer(payload) ? payload : Buffer.from(payload, 'latin1');
  const head = Buffer.alloc(4); head.writeUInt16BE(0xff00 | marker, 0); head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, body]);
}
/** One PNG chunk with its checksum. */
function pngChunk(type: string, data: Buffer | string) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), Buffer.isBuffer(data) ? data : Buffer.from(data, 'latin1')]);
  const out = Buffer.alloc(body.length + 8); out.writeUInt32BE(body.length - 4, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}
/** One RIFF chunk as used by WebP, padded to an even length. */
function riffChunk(type: string, data: Buffer | string) {
  const body = Buffer.isBuffer(data) ? data : Buffer.from(data, 'latin1');
  const head = Buffer.alloc(8); head.write(type, 0, 'latin1'); head.writeUInt32LE(body.length, 4);
  return Buffer.concat([head, body, Buffer.alloc(body.length & 1)]);
}
/** A minimal little-endian EXIF block: an Orientation tag and an Artist tag holding a name. */
function tinyExif(orientation: number) {
  const tiff = Buffer.alloc(8 + 2 + 24 + 4 + 12);
  tiff.write('II', 0, 'latin1'); tiff.writeUInt16LE(42, 2); tiff.writeUInt32LE(8, 4); tiff.writeUInt16LE(2, 8);
  tiff.writeUInt16LE(0x0112, 10); tiff.writeUInt16LE(3, 12); tiff.writeUInt32LE(1, 14); tiff.writeUInt16LE(orientation, 18);
  tiff.writeUInt16LE(0x013b, 22); tiff.writeUInt16LE(2, 24); tiff.writeUInt32LE(12, 26); tiff.writeUInt32LE(38, 30);
  tiff.write('SecretOwner\0', 38, 'latin1');
  return tiff;
}
const options = (page: Page, label: string) => page.getByLabel(label).locator('option').evaluateAll(list => list.map(option => (option as HTMLOptionElement).value));
const setQuality = (page: Page, value: number) => page.getByLabel(/^Quality/).fill(String(value));

test.describe('image-compress', () => {
  test('every output format, quality and maximum width', async ({ page }) => {
    await open(page, 'image/compress', g2('photo.jpg'));
    expect(await options(page, 'Output format')).toEqual(['original', 'webp', 'jpg', 'png']);
    // A JPG stays a JPG unless another format is chosen.
    await expect(page.getByLabel('Output format')).toHaveValue('original');
    const sizes: Record<string, number> = {};
    for (const format of ['webp', 'jpg', 'png', 'original']) {
      await page.getByLabel('Output format').selectOption(format);
      const file = await output(page, 'Compress Image');
      const expected = format === 'original' ? 'jpg' : format;
      expect(file.name).toBe(`photo-compress.${expected}`);
      expect(kind(file.bytes)).toBe(expected);
      expect(await decode(page, file.bytes)).toMatchObject({ width: 1600, height: 1200 });
      sizes[format] = file.bytes.length;
      await again(page, g2('photo.jpg'));
    }
    // The default quality really compresses a photo, and lossless PNG is the largest.
    const original = (await readFile(g2('photo.jpg'))).length;
    expect(sizes.jpg).toBeLessThan(original);
    expect(sizes.webp).toBeLessThan(original);
    expect(sizes.png).toBeGreaterThan(sizes.jpg);
    // Lower quality gives a smaller file.
    await page.getByLabel('Output format').selectOption('jpg');
    await setQuality(page, 20);
    const low = await output(page, 'Compress Image');
    expect(low.bytes.length).toBeLessThan(sizes.jpg * 0.6);
    // Maximum width shrinks a wider image and keeps its shape. It never enlarges.
    await again(page, g2('photo.jpg'));
    await page.getByLabel('Maximum width (px)').fill('800');
    expect(await decode(page, (await output(page, 'Compress Image')).bytes)).toMatchObject({ width: 800, height: 600 });
    await again(page, g2('quadrants.png'));
    await page.getByLabel('Maximum width (px)').fill('1920');
    expect(await decode(page, (await output(page, 'Compress Image')).bytes)).toMatchObject({ width: 400, height: 300 });
  });

  test('several files at once, including a non-ASCII name', async ({ page }) => {
    await open(page, 'image/compress', [fixture('私密-image.png'), g2('photo.jpg'), g2('transparent.png')]);
    // By default every file keeps its own format.
    await run(page, 'Compress Image');
    await expect(page.locator('.output-file strong')).toHaveText(['私密-image-compress.png', 'photo-compress.jpg', 'transparent-compress.png']);
    await page.getByRole('button', { name: 'Process another' }).click();
    await page.getByLabel('Select files', { exact: true }).setInputFiles([fixture('私密-image.png'), g2('photo.jpg'), g2('transparent.png')]);
    await page.getByLabel('Output format').selectOption('webp');
    await run(page, 'Compress Image');
    await expect(page.locator('.output-file strong')).toHaveText(['私密-image-compress.webp', 'photo-compress.webp', 'transparent-compress.webp']);
    const first = await download(page, 0);
    expect(first.name).toBe('私密-image-compress.webp');
    expect(await decode(page, first.bytes)).toMatchObject({ width: 1920, height: 1080 });
    // Transparency survives WebP compression.
    const transparent = await decode(page, (await download(page, 2)).bytes, [[5, 5], [100, 100]]);
    expect(transparent.colours[0][3]).toBe(0);
    near(transparent.colours[1], RED);
  });
});

test.describe('image-compress keeps the input format without growing the file', () => {
  test('a PNG comes back as a smaller PNG with exactly the same pixels', async ({ page }) => {
    for (const file of [g2('subject.png'), g2('quadrants.png'), g2('transparent.png'), fixture('ocr-text.png'), fixture('私密-image.png'), fixture('embedded-alpha.png')]) {
      const source = await readFile(file);
      await open(page, 'image/compress', file);
      const out = await output(page, 'Compress Image');
      expect(kind(out.bytes), file).toBe('png');
      expect(out.bytes.length, file).toBeLessThan(source.length);
      expect(await pixelHash(page, out.bytes), file).toBe(await pixelHash(page, source));
    }
  });

  test('the PNG is stored in the smallest layout its pixels allow', async ({ page }) => {
    // Byte 24 of a PNG is its bit depth and byte 25 its colour type: 0 grey, 2 RGB, 3 palette, 6 RGB with alpha.
    const layout = async (file: string) => { await open(page, 'image/compress', file); const out = await output(page, 'Compress Image'); return [out.bytes[24], out.bytes[25]]; };
    expect(await layout(g2('quadrants.png'))).toEqual([2, 3]); // four colours: a 2-bit palette
    expect(await layout(g2('transparent.png'))).toEqual([1, 3]); // red and transparent: a 1-bit palette with transparency
    expect(await layout(g2('subject.png'))).toEqual([8, 2]); // an opaque photo: no alpha channel
    expect(await layout(fixture('ocr-text.png'))).toEqual([8, 0]); // grey text: one channel
  });

  test('an image that is already compact is returned unchanged and the result says so', async ({ page }) => {
    // A PNG this tool has already compressed cannot get smaller.
    await open(page, 'image/compress', g2('subject.png'));
    const once = await output(page, 'Compress Image');
    await expect(resultNote(page)).not.toContainText('original kept');
    await openBytes(page, 'image/compress', { name: 'compact.png', mimeType: 'image/png', buffer: once.bytes });
    const twice = await output(page, 'Compress Image');
    expect(twice.name).toBe('compact-compress.png');
    expect(twice.bytes.equals(once.bytes)).toBe(true);
    await expect(resultNote(page)).toHaveText(/ · Already compact, original kept$/);
    // A JPG saved at low quality would grow at the default quality. It is kept as it is.
    await open(page, 'image/compress', g2('photo.jpg'));
    await setQuality(page, 20);
    const low = await output(page, 'Compress Image');
    await openBytes(page, 'image/compress', { name: 'low.JPG', mimeType: 'image/jpeg', buffer: low.bytes });
    const kept = await output(page, 'Compress Image');
    expect(kept.name).toBe('low-compress.jpg');
    expect(kept.bytes.equals(low.bytes)).toBe(true);
    await expect(resultNote(page)).toHaveText(/ · Already compact, original kept$/);
    // Asking for a smaller picture or another format is still honoured.
    await openBytes(page, 'image/compress', { name: 'compact.png', mimeType: 'image/png', buffer: once.bytes });
    await page.getByLabel('Maximum width (px)').fill('256');
    expect(await decode(page, (await output(page, 'Compress Image')).bytes)).toMatchObject({ width: 256, height: 256 });
    await expect(resultNote(page)).not.toContainText('original kept');
  });
});

test.describe('image-resize', () => {
  test('starts at the image size, then resizes by pixels with and without the aspect ratio', async ({ page }) => {
    await open(page, 'image/resize', g2('quadrants.png'));
    // The fields start at the image's own size, so the default never enlarges a small image.
    await expect(page.getByLabel('Width (px)')).toHaveValue('400');
    await expect(page.getByTestId('resize-note')).toHaveText('Original 400 × 300 px. Result 400 × 300 px.');
    await expect(page.getByLabel('Output format')).toHaveValue('original');
    await page.getByLabel('Width (px)').fill('200');
    await expect(page.getByTestId('resize-note')).toHaveText('Original 400 × 300 px. Result 200 × 150 px.');
    let file = await output(page, 'Resize Image');
    expect(file.name).toBe('quadrants-resize.png');
    expect(kind(file.bytes)).toBe('png');
    expect(await corners(page, file.bytes)).toEqual({ width: 200, height: 150, tl: RED, tr: GREEN, bl: BLUE, br: YELLOW });
    // Without the aspect ratio both sides are free.
    await again(page, g2('quadrants.png'));
    await page.getByLabel('Keep aspect ratio').uncheck();
    await expect(page.getByLabel('Height (px)')).toHaveValue('300');
    await page.getByLabel('Width (px)').fill('120');
    await page.getByLabel('Height (px)').fill('240');
    file = await output(page, 'Resize Image');
    expect(await corners(page, file.bytes)).toEqual({ width: 120, height: 240, tl: RED, tr: GREEN, bl: BLUE, br: YELLOW });
    // Enlarging is allowed when asked for.
    await again(page, g2('quadrants.png'));
    await page.getByLabel('Keep aspect ratio').check();
    await page.getByLabel('Width (px)').fill('800');
    expect(await decode(page, (await output(page, 'Resize Image')).bytes)).toMatchObject({ width: 800, height: 600 });
  });

  test('percentage mode and every output format', async ({ page }) => {
    await open(page, 'image/resize', g2('photo.jpg'));
    expect(await options(page, 'Output format')).toEqual(['original', 'webp', 'jpg', 'png']);
    await page.getByLabel('Resize by').selectOption('percentage');
    await page.getByLabel('Scale (%)').fill('25');
    await expect(page.getByTestId('resize-note')).toHaveText('Original 1600 × 1200 px. Result 400 × 300 px.');
    for (const format of ['original', 'webp', 'jpg', 'png']) {
      await page.getByLabel('Output format').selectOption(format);
      const file = await output(page, 'Resize Image');
      const expected = format === 'original' ? 'jpg' : format;
      expect(file.name).toBe(`photo-resize.${expected}`);
      expect(kind(file.bytes)).toBe(expected);
      expect(await decode(page, file.bytes)).toMatchObject({ width: 400, height: 300 });
      await again(page, g2('photo.jpg'));
      await page.getByLabel('Resize by').selectOption('percentage');
      await page.getByLabel('Scale (%)').fill('25');
    }
    await page.getByLabel('Scale (%)').fill('150');
    expect(await decode(page, (await output(page, 'Resize Image')).bytes)).toMatchObject({ width: 2400, height: 1800 });
  });
});

test.describe('image-convert', () => {
  test('every input format converts to every output format', async ({ page }) => {
    const inputs = ['quadrants.png', 'quadrants.webp', 'quadrants.avif', 'rotated-exif.jpg', 'tiny.bmp', 'tiny.gif'];
    await open(page, 'image/convert', inputs.map(g2));
    // AVIF cannot be written by any browser canvas, so it is not offered.
    expect(await options(page, 'Output format')).toEqual(['webp', 'jpg', 'png']);
    for (const format of ['webp', 'jpg', 'png']) {
      await page.getByLabel('Output format').selectOption(format);
      await run(page, 'Image Converter');
      // quadrants.png, .webp and .avif share a base name: outputs are numbered instead of colliding.
      await expect(page.locator('.output-file strong')).toHaveText([`quadrants-convert.${format}`, `quadrants-convert (2).${format}`, `quadrants-convert (3).${format}`, `rotated-exif-convert.${format}`, `tiny-convert.${format}`, `tiny-convert (2).${format}`]);
      // Every result decodes at the right size (read from the result previews).
      const sizes = await page.locator('.result-preview').evaluateAll(async list => Promise.all(list.map(async element => { const image = element as HTMLImageElement; await image.decode(); return [image.naturalWidth, image.naturalHeight]; })));
      expect(sizes).toEqual([[400, 300], [400, 300], [400, 300], [300, 400], [4, 2], [1, 1]]);
      // Bytes and colours are checked on the PNG, AVIF and BMP inputs.
      for (const index of [0, 2]) {
        const file = await download(page, index);
        expect(kind(file.bytes)).toBe(format);
        const image = await corners(page, file.bytes);
        expect(image).toMatchObject({ width: 400, height: 300 });
        near(image.tl, RED, 30); near(image.tr, GREEN, 30); near(image.bl, BLUE, 30); near(image.br, YELLOW, 30);
      }
      const bmpFile = await download(page, 4);
      expect(kind(bmpFile.bytes)).toBe(format);
      const bmp = await decode(page, bmpFile.bytes, [[0, 0], [0, 1]]);
      // JPG and WebP blend neighbouring colours in an image this small, so colours are checked in the lossless format only.
      if (format === 'png') { near(bmp.colours[0], RED, 40); near(bmp.colours[1], BLUE, 40); }
      await again(page, inputs.map(g2));
    }
  });

  test('transparency is kept in PNG and WebP and becomes white in JPG', async ({ page }) => {
    await open(page, 'image/convert', g2('transparent.png'));
    for (const format of ['png', 'webp', 'jpg']) {
      await page.getByLabel('Output format').selectOption(format);
      const image = await decode(page, (await output(page, 'Image Converter')).bytes, [[5, 5], [100, 100]]);
      if (format === 'jpg') near(image.colours[0], [255, 255, 255, 255]); else expect(image.colours[0][3]).toBe(0);
      near(image.colours[1], RED);
      await again(page, g2('transparent.png'));
    }
  });

  test('a photo stored sideways with an EXIF rotation comes out upright', async ({ page }) => {
    await open(page, 'image/convert', g2('rotated-exif.jpg'));
    await page.getByLabel('Output format').selectOption('png');
    const image = await corners(page, (await output(page, 'Image Converter')).bytes);
    // Stored 400x300, displayed rotated 90 degrees clockwise: blue ends up top-left, red top-right.
    expect(image).toMatchObject({ width: 300, height: 400 });
    near(image.tl, BLUE, 30); near(image.tr, RED, 30); near(image.bl, YELLOW, 30); near(image.br, GREEN, 30);
  });
});

test.describe('image-metadata', () => {
  test('camera, date and GPS tags are really gone in every format', async ({ page }) => {
    const source = await readFile(g2('photo-exif.jpg'));
    expect(await exifr.parse(source, true)).toMatchObject({ Make: 'OhMyCam', Model: 'QA-1000', latitude: expect.any(Number) });
    await open(page, 'image/remove-metadata', g2('photo-exif.jpg'));
    expect(await options(page, 'Output format')).toEqual(['original', 'webp', 'jpg', 'png']);
    // A JPG stays a JPG by default.
    await expect(page.getByLabel('Output format')).toHaveValue('original');
    for (const format of ['original', 'jpg', 'png', 'webp']) {
      await page.getByLabel('Output format').selectOption(format);
      const file = await output(page, 'Remove Image Metadata');
      const expected = format === 'original' ? 'jpg' : format;
      expect(file.name).toBe(`photo-exif-metadata.${expected}`);
      expect(kind(file.bytes)).toBe(expected);
      for (const secret of ['OhMyCam', 'QA-1000', 'FixtureWriter', '2024:03:15', 'Exif\0\0']) expect(file.bytes.includes(secret), `${format} still contains ${JSON.stringify(secret)}`).toBe(false);
      const tags = (await exifr.parse(file.bytes, true).catch(() => undefined)) ?? {};
      for (const key of ['Make', 'Model', 'Software', 'DateTimeOriginal', 'GPSLatitude', 'GPSLongitude', 'latitude', 'longitude', 'ISO']) expect(tags[key], `${format} still has ${key}`).toBeUndefined();
      expect(await decode(page, file.bytes)).toMatchObject({ width: 1600, height: 1200 });
      await again(page, g2('photo-exif.jpg'));
    }
  });

  test('the clean copy of a rotated photo still displays upright and PNG stays lossless', async ({ page }) => {
    await open(page, 'image/remove-metadata', g2('rotated-exif.jpg'));
    const rotated = await output(page, 'Remove Image Metadata');
    expect(kind(rotated.bytes)).toBe('jpg');
    // The picture is not re-encoded, so the rotation stays a tag. It is the only tag left.
    expect(await exifr.parse(rotated.bytes, { tiff: true, exif: true, gps: true, iptc: true, xmp: true, icc: false, jfif: false })).toEqual({ Orientation: 'Rotate 90 CW' });
    expect(rotated.bytes.length).toBeLessThan((await readFile(g2('rotated-exif.jpg'))).length);
    const image = await corners(page, rotated.bytes);
    expect(image).toMatchObject({ width: 300, height: 400 });
    near(image.tl, BLUE, 30); near(image.br, GREEN, 30);
    await again(page, g2('quadrants.png'));
    const png = await output(page, 'Remove Image Metadata');
    expect(kind(png.bytes)).toBe('png');
    expect(await corners(page, png.bytes)).toEqual({ width: 400, height: 300, tl: RED, tr: GREEN, bl: BLUE, br: YELLOW });
  });
});

test.describe('image-metadata without re-encoding', () => {
  const SECRETS = ['SecretOwner', 'SecretCaption', 'SecretComment', 'SecretTrailer', 'SecretXmp', 'SecretVendor'];
  const expectNoSecrets = (bytes: Buffer) => { for (const secret of SECRETS) expect(bytes.includes(secret), secret).toBe(false); };

  test('a JPG keeps its picture data byte for byte and never grows', async ({ page }) => {
    // photo-exif.jpg is photo.jpg plus an EXIF block, so the clean copy must be photo.jpg again, colour profile included.
    const plain = await readFile(g2('photo.jpg'));
    await open(page, 'image/remove-metadata', g2('photo-exif.jpg'));
    const clean = await output(page, 'Remove Image Metadata');
    expect(clean.bytes.equals(plain)).toBe(true);
    expect(clean.bytes.includes('ICC_PROFILE')).toBe(true);
    await expect(resultNote(page)).toHaveText(/ · Picture data untouched$/);
    // Every kind of metadata block, a thumbnail header and data hidden after the end of the picture.
    const loaded = Buffer.concat([
      plain.subarray(0, 2), jpegSegment(0xe0, plain.subarray(6, 20)), jpegSegment(0xe0, 'JFXX\0\x10SecretVendor'), jpegSegment(0xe1, Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tinyExif(1)])),
      jpegSegment(0xe1, 'http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>SecretXmp</x:xmpmeta>'), jpegSegment(0xed, 'Photoshop 3.0\x008BIM\x04\x04SecretCaption'), jpegSegment(0xe2, 'MPF\0SecretVendor'),
      jpegSegment(0xfe, 'SecretComment'), jpegSegment(0xeb, 'JP\0SecretVendor'), plain.subarray(20), Buffer.from('SecretTrailer with a hidden video'),
    ]);
    for (const secret of SECRETS) expect(loaded.includes(secret), secret).toBe(true);
    await openBytes(page, 'image/remove-metadata', { name: 'loaded.jpeg', mimeType: 'image/jpeg', buffer: loaded });
    const stripped = await output(page, 'Remove Image Metadata');
    expect(stripped.name).toBe('loaded-metadata.jpg');
    expect(stripped.bytes.equals(plain)).toBe(true);
    expectNoSecrets(stripped.bytes);
  });

  test('a sideways JPG keeps only its rotation tag', async ({ page }) => {
    const source = await readFile(g2('rotated-exif.jpg'));
    await open(page, 'image/remove-metadata', g2('rotated-exif.jpg'));
    const clean = await output(page, 'Remove Image Metadata');
    for (const secret of ['OhMyCam', 'QA-1000', 'FixtureWriter', '2024:03:15']) expect(clean.bytes.includes(secret), secret).toBe(false);
    // Everything from the first quantisation table to the end of the picture is the original data.
    const from = (bytes: Buffer) => bytes.subarray(bytes.indexOf(Buffer.from([0xff, 0xdb])));
    expect(from(clean.bytes).equals(from(source))).toBe(true);
    expect(await decode(page, clean.bytes)).toMatchObject({ width: 300, height: 400 });
  });

  test('a PNG and a WebP lose their metadata chunks and nothing else', async ({ page }) => {
    const png = await readFile(g2('quadrants.png'));
    const header = png.subarray(0, 33); // signature and IHDR
    const loadedPng = Buffer.concat([header, pngChunk('tEXt', 'Author\0SecretOwner'), pngChunk('iTXt', 'XML:com.adobe.xmp\0\0\0\0\0SecretXmp'), pngChunk('eXIf', tinyExif(1)), pngChunk('tIME', Buffer.from([7, 232, 3, 15, 10, 20, 30])), pngChunk('prVt', 'SecretVendor'), png.subarray(33), Buffer.from('SecretTrailer')]);
    await openBytes(page, 'image/remove-metadata', { name: 'loaded.png', mimeType: 'image/png', buffer: loadedPng });
    const cleanPng = await output(page, 'Remove Image Metadata');
    expect(cleanPng.name).toBe('loaded-metadata.png');
    expect(cleanPng.bytes.equals(png)).toBe(true);
    await expect(resultNote(page)).toHaveText(/ · Picture data untouched$/);

    const webp = await readFile(g2('quadrants.webp'));
    expect(webp.toString('latin1', 12, 16)).toBe('VP8X');
    const flagged = Buffer.from(webp); flagged[20] |= 0x0c; // the header now announces EXIF and XMP chunks
    const loadedWebp = Buffer.concat([flagged, riffChunk('EXIF', tinyExif(1)), riffChunk('XMP ', '<x:xmpmeta>SecretXmp</x:xmpmeta>'), riffChunk('priv', 'SecretVendor')]);
    loadedWebp.writeUInt32LE(loadedWebp.length - 8, 4);
    await openBytes(page, 'image/remove-metadata', { name: 'loaded.webp', mimeType: 'image/webp', buffer: loadedWebp });
    const cleanWebp = await output(page, 'Remove Image Metadata');
    expect(cleanWebp.name).toBe('loaded-metadata.webp');
    expect(cleanWebp.bytes.equals(webp)).toBe(true);
    expect(await corners(page, cleanWebp.bytes)).toMatchObject({ width: 400, height: 300 });
  });

  test('a PNG or WebP with an EXIF rotation is re-encoded upright, and other formats are re-encoded too', async ({ page }) => {
    const png = await readFile(g2('quadrants.png'));
    const turned = Buffer.concat([png.subarray(0, 33), pngChunk('eXIf', tinyExif(6)), png.subarray(33)]);
    await openBytes(page, 'image/remove-metadata', { name: 'turned.png', mimeType: 'image/png', buffer: turned });
    const clean = await output(page, 'Remove Image Metadata');
    expect(kind(clean.bytes)).toBe('png');
    expectNoSecrets(clean.bytes);
    expect(clean.bytes.includes('eXIf')).toBe(false);
    // The clean copy shows the picture the way the browser showed the original.
    expect(await pixelHash(page, clean.bytes)).toBe(await pixelHash(page, turned));
    await expect(resultNote(page)).not.toContainText('untouched');
    await open(page, 'image/remove-metadata', g2('quadrants.avif'));
    expect(kind((await output(page, 'Remove Image Metadata')).bytes)).toBe('png');
  });
});

test.describe('image-batch', () => {
  test('defaults convert without resizing, and each resize mode applies to every file', async ({ page }) => {
    const inputs = [g2('quadrants.png'), g2('photo.jpg'), fixture('私密-image.png')];
    await open(page, 'image/batch', inputs);
    // One format control and one quality control, not two of each.
    await expect(page.getByLabel('Output format')).toHaveCount(1);
    await expect(page.getByLabel(/^Quality/)).toHaveCount(1);
    expect(await options(page, 'Output format')).toEqual(['original', 'webp', 'jpg', 'png']);
    await expect(page.getByLabel('Resize by')).toHaveValue('none');
    await run(page, 'Batch Processor');
    await expect(page.locator('.output-file strong')).toHaveText(['quadrants-batch.webp', 'photo-batch.webp', '私密-image-batch.webp']);
    const expectedSizes = [[400, 300], [1600, 1200], [1920, 1080]];
    for (const [index, [width, height]] of expectedSizes.entries()) {
      const file = await download(page, index);
      expect(kind(file.bytes)).toBe('webp');
      expect(await decode(page, file.bytes)).toMatchObject({ width, height });
    }
    // Percentage.
    await again(page, inputs);
    await page.getByLabel('Resize by').selectOption('percentage');
    await page.getByLabel('Scale (%)').fill('50');
    await page.getByLabel('Output format').selectOption('jpg');
    await run(page, 'Batch Processor');
    for (const [index, [width, height]] of expectedSizes.entries()) {
      const file = await download(page, index);
      expect(kind(file.bytes)).toBe('jpg');
      expect(await decode(page, file.bytes)).toMatchObject({ width: width / 2, height: height / 2 });
    }
    // Pixels, keeping each file's own shape, with "Same as input" formats.
    await again(page, inputs);
    await page.getByLabel('Resize by').selectOption('pixels');
    await page.getByLabel('Width (px)').fill('200');
    await page.getByLabel('Output format').selectOption('original');
    await run(page, 'Batch Processor');
    await expect(page.locator('.output-file strong')).toHaveText(['quadrants-batch.png', 'photo-batch.jpg', '私密-image-batch.png']);
    expect(await decode(page, (await download(page, 0)).bytes)).toMatchObject({ width: 200, height: 150 });
    expect(await decode(page, (await download(page, 1)).bytes)).toMatchObject({ width: 200, height: 150 });
    expect(await decode(page, (await download(page, 2)).bytes)).toMatchObject({ width: 200, height: 113 });
    // Pixels with a fixed width and height.
    await again(page, inputs);
    await page.getByLabel('Resize by').selectOption('pixels');
    await page.getByLabel('Keep aspect ratio').uncheck();
    await page.getByLabel('Width (px)').fill('64');
    await page.getByLabel('Height (px)').fill('48');
    await page.getByLabel('Output format').selectOption('png');
    await run(page, 'Batch Processor');
    for (const index of [0, 1, 2]) expect(await decode(page, (await download(page, index)).bytes)).toMatchObject({ width: 64, height: 48 });
  });

  test('a damaged file is reported and the good files still come out', async ({ page }) => {
    await open(page, 'image/batch', [g2('quadrants.png'), g2('truncated.jpg')]);
    await run(page, 'Batch Processor');
    await expect(page.locator('.output-file strong')).toHaveText(['quadrants-batch.webp']);
    await expect(page.locator('.results .error')).toContainText('1 files could not be processed: truncated.jpg');
    await expect(page.getByRole('button', { name: 'Retry failed files' })).toBeVisible();
  });
});

test.describe('image-form-size', () => {
  const presets: [string, number, number, number, number][] = [['bank-photo', 200, 230, 20, 50], ['bank-signature', 140, 60, 10, 20], ['bank-thumb', 240, 240, 20, 50], ['bank-declaration', 800, 400, 50, 100], ['ssc-photo', 350, 450, 20, 50], ['ssc-signature', 300, 100, 10, 20]];
  test('every fixed preset gives exact pixels inside its KB range', async ({ page }) => {
    await open(page, 'image/form-photo', g2('photo.jpg'));
    await expect(page.getByLabel('Output format')).toHaveCount(0);
    for (const [preset, width, height, minKb, maxKb] of presets) {
      await page.getByLabel('Form preset').selectOption(preset);
      await expect(page.getByLabel('Width (px)')).toHaveValue(String(width));
      await expect(page.getByLabel('Maximum size (KB)')).toHaveValue(String(maxKb));
      const file = await output(page, 'Photo and Signature for Forms');
      expect(file.name).toBe(`photo-${width}x${height}.jpg`);
      expect(kind(file.bytes)).toBe('jpg');
      expect(await decode(page, file.bytes)).toMatchObject({ width, height });
      expect(file.bytes.length, preset).toBeGreaterThanOrEqual(minKb * 1024);
      expect(file.bytes.length, preset).toBeLessThanOrEqual(maxKb * 1024);
      await again(page, g2('photo.jpg'));
    }
  });

  test('"under N KB" presets keep the shape and use the size they are given', async ({ page }) => {
    await open(page, 'image/form-photo', g2('photo.jpg'));
    for (const maxKb of [20, 50, 100, 200]) {
      await page.getByLabel('Form preset').selectOption(`under-${maxKb}`);
      const file = await output(page, 'Photo and Signature for Forms');
      expect(kind(file.bytes)).toBe('jpg');
      expect(file.bytes.length).toBeLessThanOrEqual(maxKb * 1024);
      // Most of the allowed size is used, not thrown away.
      expect(file.bytes.length).toBeGreaterThan(maxKb * 1024 * 0.6);
      const { width, height } = await decode(page, file.bytes);
      expect(width).toBeLessThanOrEqual(1600);
      expect(Math.abs(width / height - 4 / 3)).toBeLessThan(0.02);
      await again(page, g2('photo.jpg'));
    }
  });

  test('custom sizes: one side only, a transparent image on white, padding to a minimum, and clear errors', async ({ page }) => {
    await open(page, 'image/form-photo', g2('photo.jpg'));
    // Width only keeps the shape.
    await page.getByLabel('Width (px)').fill('300');
    await page.getByLabel('Height (px)').fill('0');
    await expect(page.getByLabel('Form preset')).toHaveValue('custom');
    await page.getByLabel('Minimum size (KB)').fill('0');
    await page.getByLabel('Maximum size (KB)').fill('40');
    let file = await output(page, 'Photo and Signature for Forms');
    expect(await decode(page, file.bytes)).toMatchObject({ width: 300, height: 225 });
    expect(file.bytes.length).toBeLessThanOrEqual(40 * 1024);
    // Height only.
    await again(page, g2('photo.jpg'));
    await page.getByLabel('Width (px)').fill('0');
    await page.getByLabel('Height (px)').fill('150');
    file = await output(page, 'Photo and Signature for Forms');
    expect(await decode(page, file.bytes)).toMatchObject({ width: 200, height: 150 });
    // A flat image is far below the minimum: it is padded up to it without changing the picture.
    await again(page, g2('transparent.png'));
    await page.getByLabel('Width (px)').fill('100');
    await page.getByLabel('Height (px)').fill('100');
    await page.getByLabel('Minimum size (KB)').fill('30');
    await page.getByLabel('Maximum size (KB)').fill('60');
    file = await output(page, 'Photo and Signature for Forms');
    expect(file.bytes.length).toBeGreaterThanOrEqual(30 * 1024);
    expect(file.bytes.length).toBeLessThanOrEqual(60 * 1024);
    const padded = await decode(page, file.bytes, [[2, 2], [50, 50]]);
    expect(padded).toMatchObject({ width: 100, height: 100 });
    near(padded.colours[0], [255, 255, 255, 255]); // transparent areas become white
    near(padded.colours[1], RED, 30);
    // A minimum above the maximum is explained.
    await again(page, g2('photo.jpg'));
    await page.getByLabel('Minimum size (KB)').fill('80');
    await page.getByLabel('Maximum size (KB)').fill('40');
    await page.getByRole('button', { name: 'Photo and Signature for Forms', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('The minimum size must be smaller than the maximum size.');
  });
});

test.describe('image-exif', () => {
  test('reports camera, date and GPS values as readable text', async ({ page }) => {
    await open(page, 'image/exif', g2('photo-exif.jpg'));
    // The report is text: image format and quality controls do not belong here.
    await expect(page.getByLabel('Output format')).toHaveCount(0);
    await expect(page.getByLabel(/^Quality/)).toHaveCount(0);
    const file = await output(page, 'View Image EXIF');
    expect(file.name).toBe('photo-exif-metadata.txt');
    const lines = file.bytes.toString('utf8').split('\n');
    expect(lines[0]).toBe('Metadata report for photo-exif.jpg');
    for (const line of ['Location: 17.385000, 78.486667 (this image reveals where it was taken)', 'Make: OhMyCam', 'Model: QA-1000', 'Orientation: Horizontal (normal)', 'Software: FixtureWriter 1.0', 'DateTimeOriginal: 2024-03-15 10:20:30', 'ISO: 200', 'GPSLatitude: 17, 23, 6', 'GPSLongitudeRef: E']) expect(lines).toContain(line);
    // No colour-profile byte dumps.
    expect(file.bytes.toString('utf8')).not.toMatch(/ProfileDescription|RedMatrixColumn|\{"0":/);
    // A metadata report is the end of the road: no spreadsheet or document tools are offered for it.
    await expect(page.locator('.output-file')).toHaveCount(1);
    await expect(page.locator('.continue-with')).toHaveCount(0);
    await again(page, g2('rotated-exif.jpg'));
    expect((await output(page, 'View Image EXIF')).bytes.toString('utf8')).toContain('Orientation: Rotate 90 CW');
  });

  test('an image without metadata says so instead of failing', async ({ page }) => {
    for (const name of ['quadrants.png', 'quadrants.webp', 'quadrants.avif', 'photo.jpg']) {
      await open(page, 'image/exif', g2(name));
      const file = await output(page, 'View Image EXIF');
      expect(file.bytes.toString('utf8')).toBe(`Metadata report for ${name}\n\nNo EXIF, GPS, IPTC or XMP metadata was found in this image.\n`);
    }
  });
});

test.describe('image-crop', () => {
  test('typed pixels cut exactly that area', async ({ page }) => {
    await open(page, 'image/crop', g2('quadrants.png'));
    await expect(page.getByTestId('crop-summary')).toHaveText('Original 400 × 300 px. Result 400 × 300 px.');
    // 100x50 centred on the point where the four colours meet.
    await page.getByLabel('Crop width (px)').fill('100');
    await page.getByLabel('Crop height (px)').fill('50');
    await page.getByLabel('Left (px)').fill('150');
    await page.getByLabel('Top (px)').fill('125');
    await expect(page.getByTestId('crop-summary')).toHaveText('Original 400 × 300 px. Result 100 × 50 px.');
    let file = await output(page, 'Crop Image');
    expect(file.name).toBe('quadrants-crop.png');
    expect(await corners(page, file.bytes)).toEqual({ width: 100, height: 50, tl: RED, tr: GREEN, bl: BLUE, br: YELLOW });
    // Only the bottom-right quadrant.
    await again(page, g2('quadrants.png'));
    await page.getByLabel('Crop width (px)').fill('200');
    await page.getByLabel('Crop height (px)').fill('150');
    await page.getByLabel('Left (px)').fill('200');
    await page.getByLabel('Top (px)').fill('150');
    file = await output(page, 'Crop Image');
    expect(await corners(page, file.bytes)).toEqual({ width: 200, height: 150, tl: YELLOW, tr: YELLOW, bl: YELLOW, br: YELLOW });
    // The area cannot leave the image: an oversized width is cut back to what fits.
    await again(page, g2('quadrants.png'));
    await page.getByLabel('Left (px)').fill('300');
    await page.getByLabel('Crop width (px)').fill('900');
    await expect(page.getByLabel('Crop width (px)')).toHaveValue('100');
    expect(await decode(page, (await output(page, 'Crop Image')).bytes)).toMatchObject({ width: 100, height: 300 });
  });

  test('every crop shape keeps the largest centred area of that shape', async ({ page }) => {
    await open(page, 'image/crop', g2('quadrants.png'));
    expect(await options(page, 'Crop shape')).toEqual(['free', '1:1', '4:3', '3:2', '16:9', '3:4', '2:3', '9:16']);
    const expected: Record<string, [number, number]> = { 'free': [400, 300], '1:1': [300, 300], '4:3': [400, 300], '3:2': [400, 267], '16:9': [400, 225], '3:4': [225, 300], '2:3': [200, 300], '9:16': [169, 300] };
    for (const [shape, [width, height]] of Object.entries(expected)) {
      await page.getByLabel('Crop shape').selectOption(shape);
      await expect(page.getByTestId('crop-summary')).toHaveText(`Original 400 × 300 px. Result ${width} × ${height} px.`);
      const image = await corners(page, (await output(page, 'Crop Image')).bytes);
      expect(image).toEqual({ width, height, tl: RED, tr: GREEN, bl: BLUE, br: YELLOW });
      await again(page, g2('quadrants.png'));
    }
    // With a shape chosen, typing one side sets the other.
    await page.getByLabel('Crop shape').selectOption('16:9');
    await page.getByLabel('Crop width (px)').fill('320');
    await expect(page.getByLabel('Crop height (px)')).toHaveValue('180');
  });

  test('rotate and flip move the colours to the right corners', async ({ page }) => {
    await open(page, 'image/crop', g2('quadrants.png'));
    expect(await options(page, 'Rotate')).toEqual(['0', '90', '270', '180']);
    const cases: [string, boolean, boolean, number, number, Rgba, Rgba, Rgba, Rgba][] = [
      ['90', false, false, 300, 400, BLUE, RED, YELLOW, GREEN],
      ['270', false, false, 300, 400, GREEN, YELLOW, RED, BLUE],
      ['180', false, false, 400, 300, YELLOW, BLUE, GREEN, RED],
      ['0', true, false, 400, 300, GREEN, RED, YELLOW, BLUE],
      ['0', false, true, 400, 300, BLUE, YELLOW, RED, GREEN],
      ['0', true, true, 400, 300, YELLOW, BLUE, GREEN, RED],
      // Turn 90 degrees clockwise, then mirror the turned picture left to right.
      ['90', true, false, 300, 400, RED, BLUE, GREEN, YELLOW],
    ];
    for (const [angle, flipH, flipV, width, height, tl, tr, bl, br] of cases) {
      await page.getByLabel('Rotate').selectOption(angle);
      await page.getByLabel('Flip horizontally').setChecked(flipH);
      await page.getByLabel('Flip vertically').setChecked(flipV);
      await expect(page.getByTestId('crop-summary')).toHaveText(`Original 400 × 300 px. Result ${width} × ${height} px.`);
      const image = await corners(page, (await output(page, 'Crop Image')).bytes);
      expect(image, `rotate ${angle} flipH ${flipH} flipV ${flipV}`).toEqual({ width, height, tl, tr, bl, br });
      await again(page, g2('quadrants.png'));
    }
  });

  test('dragging the box and its corner changes the crop area', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1400 });
    await open(page, 'image/crop', g2('quadrants.png'));
    await expect(page.getByTestId('crop-summary')).toHaveText('Original 400 × 300 px. Result 400 × 300 px.');
    const stage = (await page.locator('.crop-stage').boundingBox())!;
    const scale = 400 / stage.width;
    // Drag the bottom-right corner to the middle of the picture: the red quadrant remains.
    const handle = (await page.getByTestId('crop-handle-se').boundingBox())!;
    const grabX = handle.x + handle.width / 2, grabY = handle.y + handle.height / 2;
    await page.mouse.move(grabX, grabY);
    await page.mouse.down();
    await page.mouse.move(grabX - 200 / scale, grabY - 150 / scale, { steps: 6 });
    await page.mouse.up();
    await expect(page.getByLabel('Crop width (px)')).toHaveValue('200');
    await expect(page.getByLabel('Crop height (px)')).toHaveValue('150');
    // Drag the box itself to the bottom-right quadrant.
    const area = (await page.getByTestId('crop-area').boundingBox())!;
    await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
    await page.mouse.down();
    await page.mouse.move(area.x + area.width / 2 + 200 / scale, area.y + area.height / 2 + 150 / scale, { steps: 6 });
    await page.mouse.up();
    await expect(page.getByLabel('Left (px)')).toHaveValue('200');
    await expect(page.getByLabel('Top (px)')).toHaveValue('150');
    const image = await corners(page, (await output(page, 'Crop Image')).bytes);
    expect(image).toEqual({ width: 200, height: 150, tl: YELLOW, tr: YELLOW, bl: YELLOW, br: YELLOW });
  });

  test('output formats, and JPG and WebP inputs keep their own format', async ({ page }) => {
    await open(page, 'image/crop', g2('rotated-exif.jpg'));
    expect(await options(page, 'Output format')).toEqual(['original', 'webp', 'jpg', 'png']);
    await page.getByLabel('Crop shape').selectOption('1:1');
    for (const format of ['original', 'webp', 'jpg', 'png']) {
      await page.getByLabel('Output format').selectOption(format);
      const file = await output(page, 'Crop Image');
      expect(kind(file.bytes)).toBe(format === 'original' ? 'jpg' : format);
      expect(await decode(page, file.bytes)).toMatchObject({ width: 300, height: 300 });
      await again(page, g2('rotated-exif.jpg'));
      await page.getByLabel('Crop shape').selectOption('1:1');
    }
    await page.getByRole('button', { name: 'Clear files' }).click();
    await page.getByLabel('Select files', { exact: true }).setInputFiles(g2('quadrants.webp'));
    await page.getByLabel('Output format').selectOption('original');
    const webp = await output(page, 'Crop Image');
    expect(webp.name).toBe('quadrants-crop.webp');
    expect(kind(webp.bytes)).toBe('webp');
    // A transparent PNG rotated and saved as JPG gets a white background, not black.
    await again(page, g2('transparent.png'));
    await page.getByLabel('Rotate').selectOption('90');
    await page.getByLabel('Output format').selectOption('jpg');
    const flat = await decode(page, (await output(page, 'Crop Image')).bytes, [[5, 5], [100, 100]]);
    near(flat.colours[0], [255, 255, 255, 255]);
    near(flat.colours[1], RED);
  });
});

test.describe('image-remove-background', () => {
  test.describe.configure({ timeout: 240_000 });
  /** In subject.png the ball covers the centre and the backdrop fills the corners. */
  const points: [number, number][] = [[256, 256], [8, 8], [503, 8], [8, 503], [503, 503], [256, 40]];

  test('cuts the subject out with real transparency', async ({ page }) => {
    await open(page, 'image/remove-background', g2('subject.png'));
    // A transparent result is always PNG: no format or quality controls.
    await expect(page.getByLabel('Output format')).toHaveCount(0);
    await expect(page.getByLabel('File format')).toHaveCount(0);
    await expect(page.getByLabel(/^Quality/)).toHaveCount(0);
    expect(await options(page, 'Background')).toEqual(['transparent', 'white', 'black', 'green']);
    await expect(page.getByLabel('Background')).toHaveValue('transparent');
    const file = await output(page, 'Remove Background', 180_000);
    expect(file.name).toBe('subject-nobg.png');
    expect(kind(file.bytes)).toBe('png');
    const image = await decode(page, file.bytes, points);
    expect(image).toMatchObject({ width: 512, height: 512 });
    // The ball is kept, fully opaque and in its own colour.
    expect(image.colours[0][3]).toBeGreaterThan(250);
    expect(image.colours[0][0]).toBeGreaterThan(150);
    expect(image.colours[0][2]).toBeLessThan(140);
    // The backdrop is gone.
    for (const colour of image.colours.slice(1)) expect(colour[3]).toBeLessThan(10);
    // Measured over the whole picture: the opaque area matches the ball (radius 150 in a 512 square is 27%).
    const coverage = await page.evaluate(async base64 => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), c => c.charCodeAt(0))]), { premultiplyAlpha: 'none' });
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height); const ctx = canvas.getContext('2d', { willReadFrequently: true })!; ctx.drawImage(bitmap, 0, 0);
      const data = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data; let opaque = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 128) opaque++;
      return opaque / (bitmap.width * bitmap.height);
    }, file.bytes.toString('base64'));
    expect(coverage).toBeGreaterThan(0.24);
    expect(coverage).toBeLessThan(0.30);
  });

  test('solid backgrounds, edge softening and a JPG input', async ({ page }) => {
    const fills: Record<string, Rgba> = { white: [255, 255, 255, 255], black: [0, 0, 0, 255], green: [0, 177, 64, 255] };
    await open(page, 'image/remove-background', g2('subject.jpg'));
    for (const [background, colour] of Object.entries(fills)) {
      await page.getByLabel('Background').selectOption(background);
      const file = await output(page, 'Remove Background', 180_000);
      expect(file.name).toBe('subject-foreground.png');
      // On a solid background the PNG is opaque: colour type 2 (RGB), with no alpha channel and no transparency chunk.
      expect(file.bytes[25]).toBe(2);
      expect(file.bytes.includes('tRNS')).toBe(false);
      const image = await decode(page, file.bytes, points);
      expect(image.colours[0][0]).toBeGreaterThan(150); // the ball is still there
      for (const corner of image.colours.slice(1)) near(corner, colour, 6);
      await again(page, g2('subject.jpg'));
    }
    // A solid background can also be saved as JPG, which is smaller. The choice is not offered for a transparent result.
    await page.getByLabel('Background').selectOption('white');
    expect(await options(page, 'File format')).toEqual(['png', 'jpg']);
    await expect(page.getByLabel('File format')).toHaveValue('png');
    const png = await output(page, 'Remove Background', 180_000);
    await again(page, g2('subject.jpg'));
    await page.getByLabel('File format').selectOption('jpg');
    const jpg = await output(page, 'Remove Background', 180_000);
    expect(jpg.name).toBe('subject-foreground.jpg');
    expect(kind(jpg.bytes)).toBe('jpg');
    expect(jpg.bytes.length).toBeLessThan(png.bytes.length);
    const flat = await decode(page, jpg.bytes, points);
    expect(flat).toMatchObject({ width: 512, height: 512 });
    expect(flat.colours[0][0]).toBeGreaterThan(150);
    for (const corner of flat.colours.slice(1)) near(corner, [255, 255, 255, 255], 6);
    await again(page, g2('subject.jpg'));
    // Softening blurs the edge of the mask: a pixel just outside the ball becomes partly transparent.
    const edge: [number, number][] = [[256, 256], [8, 8], [256, 103]];
    await page.getByLabel('Background').selectOption('transparent');
    await expect(page.getByLabel('File format')).toHaveCount(0);
    const cut = await output(page, 'Remove Background', 180_000);
    // The JPG choice made for the white background does not leak into a transparent result.
    expect(cut.name).toBe('subject-nobg.png');
    const hard = await decode(page, cut.bytes, edge);
    await again(page, g2('subject.jpg'));
    await page.getByLabel('Edge softening (px)').fill('4');
    const soft = await decode(page, (await output(page, 'Remove Background', 180_000)).bytes, edge);
    expect(soft.colours[0][3]).toBeGreaterThan(250);
    expect(soft.colours[1][3]).toBeLessThan(10);
    expect(soft.colours[2][3]).toBeGreaterThan(hard.colours[2][3] + 10);
    expect(soft.colours[2][3]).toBeLessThan(250);
  });

  test('works offline once the Background Removal Model pack is downloaded from the Offline panel', async ({ page, context }) => {
    await page.goto('/image/remove-background');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.getByRole('button', { name: /Offline (ready|status)/ }).click();
    const row = page.locator('.pack-row', { hasText: 'Background Removal Model' });
    await row.getByRole('button', { name: 'Download' }).click();
    await expect(row.getByRole('button', { name: 'Ready' })).toBeVisible({ timeout: 120_000 });
    await page.getByRole('button', { name: 'Close offline status' }).click();
    await page.reload();
    await context.setOffline(true);
    await page.reload();
    await page.getByLabel('Select files', { exact: true }).setInputFiles(g2('subject.png'));
    const file = await output(page, 'Remove Background', 180_000);
    const image = await decode(page, file.bytes, points);
    expect(image.colours[0][3]).toBeGreaterThan(250);
    for (const colour of image.colours.slice(1)) expect(colour[3]).toBeLessThan(10);
    await context.setOffline(false);
  });

  test('the model is kept after the first run, so the next run needs no network', async ({ page, context }) => {
    await open(page, 'image/remove-background', g2('subject.png'));
    // The app shell is cached by the service worker on the first visit. Nothing is downloaded from the Offline panel here.
    await page.evaluate(() => navigator.serviceWorker.ready);
    await run(page, 'Remove Background', 180_000);
    expect(await page.evaluate(async () => !!(await caches.match('/engines/imgly/isnet-fp16.onnx')))).toBe(true);
    await page.reload();
    await context.setOffline(true);
    await page.reload();
    await page.getByLabel('Select files', { exact: true }).setInputFiles(g2('subject.png'));
    const image = await decode(page, (await output(page, 'Remove Background', 180_000)).bytes, points);
    expect(image.colours[0][3]).toBeGreaterThan(250);
    expect(image.colours[1][3]).toBeLessThan(10);
    await context.setOffline(false);
  });
});

test.describe('custom-recipe', () => {
  const add = (page: Page, name: string) => page.getByRole('button', { name: `+ ${name}`, exact: true }).click();
  const step = (page: Page, number: number) => page.getByRole('group', { name: new RegExp(`^Step ${number}:`) });

  test('needs a step, offers only steps it can run, and applies every step in order', async ({ page }) => {
    await open(page, 'workspace/recipe', g2('quadrants.png'));
    await expect(page.getByRole('button', { name: 'Custom Recipe', exact: true })).toBeDisabled();
    await expect(page.locator('.recipe-add button')).toHaveText(['+ Resize Image', '+ Crop Image', '+ Compress Image', '+ Image Converter']);
    // Resize to 50%, crop the middle square and turn it, then save as JPG.
    await add(page, 'Resize Image');
    await add(page, 'Crop Image');
    await add(page, 'Image Converter');
    await expect(step(page, 1).getByLabel('Scale (%)')).toHaveValue('50');
    await step(page, 2).getByLabel('Crop to shape (centred)').selectOption('1:1');
    await step(page, 2).getByLabel('Rotate').selectOption('90');
    await step(page, 3).getByLabel('Output format').selectOption('jpg');
    await step(page, 3).getByLabel(/^Quality/).fill('95');
    const file = await output(page, 'Custom Recipe');
    expect(file.name).toBe('quadrants-recipe.jpg');
    expect(kind(file.bytes)).toBe('jpg');
    const image = await corners(page, file.bytes);
    // 400x300 -> 200x150 -> middle 150x150 -> turned 90 degrees clockwise.
    expect(image).toMatchObject({ width: 150, height: 150 });
    near(image.tl, BLUE, 30); near(image.tr, RED, 30); near(image.bl, YELLOW, 30); near(image.br, GREEN, 30);
    // The run is recorded under the recipe, not under another tool.
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('image-batch');
  });

  test('step order matters, and steps can be moved and removed', async ({ page }) => {
    await open(page, 'workspace/recipe', g2('quadrants.png'));
    // Crop to 16:9 (400x225), then resize to a fixed 100x100.
    await add(page, 'Crop Image');
    await add(page, 'Resize Image');
    await step(page, 1).getByLabel('Crop to shape (centred)').selectOption('16:9');
    await step(page, 2).getByLabel('Resize by').selectOption('pixels');
    await step(page, 2).getByLabel('Keep aspect ratio').uncheck();
    await step(page, 2).getByLabel('Width (px)').fill('100');
    await step(page, 2).getByLabel('Height (px)').fill('100');
    let file = await output(page, 'Custom Recipe');
    // No Convert or Compress step: the PNG stays a PNG.
    expect(file.name).toBe('quadrants-recipe.png');
    expect(await corners(page, file.bytes)).toMatchObject({ width: 100, height: 100, tl: RED, tr: GREEN, bl: BLUE, br: YELLOW });
    // Swap the two steps: resize to 100x100 first, then crop to 16:9 gives 100x56.
    await again(page, g2('quadrants.png'));
    await expect(step(page, 1)).toContainText('1. Crop Image');
    await page.getByRole('button', { name: 'Move step 1 down' }).click();
    await expect(step(page, 1)).toContainText('1. Resize Image');
    await expect(step(page, 1).getByLabel('Width (px)')).toHaveValue('100');
    file = await output(page, 'Custom Recipe');
    expect(await decode(page, file.bytes)).toMatchObject({ width: 100, height: 56 });
    // Remove the crop: only the resize is left.
    await again(page, g2('quadrants.png'));
    await page.getByRole('button', { name: 'Remove step 2' }).click();
    await expect(page.locator('.recipe-step')).toHaveCount(1);
    file = await output(page, 'Custom Recipe');
    expect(await decode(page, file.bytes)).toMatchObject({ width: 100, height: 100 });
  });

  test('compress quality and maximum width apply, flips apply, and a batch keeps each file format', async ({ page }) => {
    await open(page, 'workspace/recipe', [g2('photo.jpg'), g2('quadrants.png'), g2('quadrants.webp')]);
    await add(page, 'Compress Image');
    await expect(step(page, 1).getByLabel('Output format')).toHaveValue('original');
    await step(page, 1).getByLabel('Maximum width (px)').fill('800');
    await step(page, 1).getByLabel(/^Quality/).fill('90');
    await run(page, 'Custom Recipe');
    await expect(page.locator('.output-file strong')).toHaveText(['photo-recipe.jpg', 'quadrants-recipe.png', 'quadrants-recipe.webp']);
    const high = await download(page, 0);
    expect(kind(high.bytes)).toBe('jpg');
    expect(await decode(page, high.bytes)).toMatchObject({ width: 800, height: 600 });
    expect(kind((await download(page, 1)).bytes)).toBe('png');
    expect(kind((await download(page, 2)).bytes)).toBe('webp');
    // Lower quality in the same recipe gives a much smaller photo.
    await again(page, [g2('photo.jpg'), g2('quadrants.png'), g2('quadrants.webp')]);
    await step(page, 1).getByLabel(/^Quality/).fill('20');
    await run(page, 'Custom Recipe');
    const low = await download(page, 0);
    expect(await decode(page, low.bytes)).toMatchObject({ width: 800, height: 600 });
    expect(low.bytes.length).toBeLessThan(high.bytes.length * 0.5);
    // Add a flip and a conversion to WebP for every file.
    await again(page, [g2('photo.jpg'), g2('quadrants.png'), g2('quadrants.webp')]);
    await add(page, 'Crop Image');
    await step(page, 2).getByLabel('Crop to shape (centred)').selectOption('free');
    await step(page, 2).getByLabel('Flip horizontally').check();
    await step(page, 2).getByLabel('Flip vertically').check();
    await add(page, 'Image Converter');
    await step(page, 3).getByLabel('Output format').selectOption('webp');
    await step(page, 3).getByLabel(/^Quality/).fill('100');
    await run(page, 'Custom Recipe');
    await expect(page.locator('.output-file strong')).toHaveText(['photo-recipe.webp', 'quadrants-recipe.webp', 'quadrants-recipe (2).webp']);
    const flipped = await corners(page, (await download(page, 1)).bytes);
    expect(flipped).toMatchObject({ width: 400, height: 300 });
    near(flipped.tl, YELLOW, 30); near(flipped.tr, BLUE, 30); near(flipped.bl, GREEN, 30); near(flipped.br, RED, 30);
  });
});

test.describe('wrong input', () => {
  const pages: [string, string][] = [['image/compress', 'Compress Image'], ['image/resize', 'Resize Image'], ['image/convert', 'Image Converter'], ['image/remove-metadata', 'Remove Image Metadata'], ['image/batch', 'Batch Processor'], ['image/form-photo', 'Photo and Signature for Forms'], ['image/exif', 'View Image EXIF'], ['image/crop', 'Crop Image'], ['image/remove-background', 'Remove Background'], ['workspace/recipe', 'Custom Recipe']];
  for (const [slug, button] of pages) test(`${slug}: text, empty, unsupported and damaged files give a clear message and the page stays usable`, async ({ page }) => {
    await page.goto('/' + slug);
    const picker = page.getByLabel('Select files', { exact: true });
    // The picker no longer offers formats that cannot be read.
    const accept = await picker.getAttribute('accept');
    expect(accept).not.toMatch(/heic|heif|tif/);
    await picker.setInputFiles(g2('not-an-image.png'));
    await expect(page.getByRole('alert')).toContainText('The file signature does not match a supported format.');
    await expect(page.getByRole('alert')).toContainText(/Choose a valid JPG, PNG.* file\./);
    await page.getByRole('button', { name: 'Clear files' }).click();
    await picker.setInputFiles(g2('empty.png'));
    await expect(page.getByRole('alert')).toContainText('An empty file cannot be processed.');
    await page.getByRole('button', { name: 'Clear files' }).click();
    await picker.setInputFiles(g2('unsupported.tiff'));
    await expect(page.getByRole('alert')).toContainText('The file signature does not match a supported format.');
    await page.getByRole('button', { name: 'Clear files' }).click();
    // A file that starts like a JPG but is cut off passes the signature check and fails while decoding.
    if (slug !== 'image/exif') {
      await picker.setInputFiles(g2('truncated.jpg'));
      await expect(page.locator('.state-label')).toHaveText('ready');
      if (slug === 'workspace/recipe') await page.getByRole('button', { name: '+ Resize Image', exact: true }).click();
      await page.getByRole('button', { name: button, exact: true }).click();
      await expect(page.getByRole('alert')).toContainText(/could not be decoded/i);
      await expect(page.locator('.state-label')).toHaveText('failed');
      await page.getByRole('button', { name: 'Clear files' }).click();
    }
    // Still usable: a good file goes through afterwards.
    const good = slug === 'image/exif' ? g2('photo-exif.jpg') : slug === 'image/remove-background' ? g2('subject.png') : g2('quadrants.png');
    await picker.setInputFiles(good);
    if (slug === 'workspace/recipe') await page.getByRole('button', { name: '+ Resize Image', exact: true }).click();
    await run(page, button, 180_000);
  });
});

test.describe('pages', () => {
  const pages: [string, string][] = [['image/compress', 'photo.jpg'], ['image/resize', 'photo.jpg'], ['image/convert', 'photo.jpg'], ['image/remove-metadata', 'photo.jpg'], ['image/batch', 'photo.jpg'], ['image/form-photo', 'photo.jpg'], ['image/exif', 'photo-exif.jpg'], ['image/crop', 'photo.jpg'], ['image/remove-background', 'subject.png'], ['workspace/recipe', 'photo.jpg']];
  for (const [width, height] of [[1280, 800], [390, 844]]) test(`no horizontal overflow and no clipped controls at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const [slug, file] of pages) {
      await open(page, slug, g2(file));
      if (slug === 'workspace/recipe') for (const name of ['Resize Image', 'Crop Image', 'Compress Image', 'Image Converter']) await page.getByRole('button', { name: `+ ${name}`, exact: true }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), slug).toBe(true);
      // Every control in the workspace sits inside the workspace.
      const outside = await page.evaluate(() => {
        const workspace = document.querySelector('.processing-workspace')!.getBoundingClientRect();
        return Array.from(document.querySelectorAll('.processing-workspace :is(input:not(.visually-hidden), select, button, label, img)')).filter(element => { const box = element.getBoundingClientRect(); return box.width > 0 && (box.left < workspace.left - 1 || box.right > workspace.right + 1); }).map(element => element.outerHTML.slice(0, 80));
      });
      expect(outside, slug).toEqual([]);
    }
  });

  test('the registry lists the formats each tool really reads and writes', async ({ request }) => {
    const html = async (slug: string) => (await request.get('/' + slug)).text();
    for (const slug of ['image/compress', 'image/resize', 'image/convert', 'image/remove-metadata', 'image/batch']) expect(await html(slug), slug).toContain('JPG, PNG, WebP, AVIF, BMP or GIF in. JPG, PNG or WebP out.');
    expect(await html('image/crop')).toContain('JPG, PNG or WebP in. JPG, PNG or WebP out.');
    expect(await html('image/exif')).toContain('JPG, PNG, WebP or AVIF in. Text report out.');
    expect(await html('image/remove-background')).toContain('JPG, PNG, WebP or AVIF in. PNG out, or JPG on a solid background.');
    expect(await html('image/form-photo')).toContain('JPG, PNG, WebP, AVIF or BMP in. JPG out, as most forms require.');
    expect(await html('workspace/recipe')).toContain('JPG, PNG, WebP or AVIF in. JPG, PNG or WebP out.');
  });
});
