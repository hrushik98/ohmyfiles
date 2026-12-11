// QA for the PDF editing tools: each test drives the real UI, downloads the result and reopens it.
import { test, expect, type Page } from '@playwright/test';
import { PDFDocument, PDFName, PDFRef } from 'pdf-lib';
import { getDocument, Util } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const base = process.env.BASE_URL || 'http://localhost:4173';
const fixture = (name: string) => path.resolve('tests/fixtures', name);
const standardFontDataUrl = path.resolve('node_modules/pdfjs-dist/standard_fonts') + '/';
const MM = 72 / 25.4;
const mimeTypes: Record<string, string> = { '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif' };

let problems: string[] = [];
let expected: string[] = [];
// Console errors raised inside the PDF worker, kept apart so a test can wait for one it knows is coming.
test.beforeEach(async ({ context, page }) => {
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      expect(url.origin).toBe(base);
      expect(request.method()).toBe('GET');
      expect(request.postData()).toBeNull();
      expect(url.search).toBe('');
    }
    await route.continue();
  });
  problems = [];
  expected = [];
  page.on('console', message => {
    if (message.type() !== 'error' && message.type() !== 'warning') return;
    problems.push(message.text());
  });
  page.on('pageerror', error => problems.push(error.message));
});
test.afterEach(() => {
  expect(problems.filter(text => !expected.some(message => text.includes(message)))).toEqual([]);
});

async function open(page: Page, slug: string, files: (string | { name: string; mimeType: string; buffer: Buffer })[]) {
  await page.goto('/' + slug);
  const payloads = await Promise.all(files.map(async file => typeof file === 'string' ? { name: file, mimeType: mimeTypes[path.extname(file)], buffer: await readFile(fixture(file)) } : file));
  await page.getByLabel('Select files', { exact: true }).setInputFiles(payloads);
  await expect(page.locator('.state-label')).toHaveText('ready');
}
async function run(page: Page, button: string) {
  await page.getByRole('button', { name: button, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible({ timeout: 90_000 });
}
// An expected outcome reaches the page as a coded message, so it is never logged as an error.
async function fails(page: Page, button: string, message: string) {
  await page.getByRole('button', { name: button, exact: true }).click();
  await expect(page.getByRole('alert')).toContainText(message, { timeout: 60_000 });
  await expect(page.getByRole('button', { name: button, exact: true })).toBeEnabled();
}
async function downloads(page: Page) {
  const files: { name: string; bytes: Buffer }[] = [];
  const buttons = page.getByRole('button', { name: 'Download', exact: true });
  for (let i = 0; i < await buttons.count(); i++) {
    const event = page.waitForEvent('download');
    await buttons.nth(i).click();
    const download = await event;
    files.push({ name: download.suggestedFilename(), bytes: await readFile((await download.path())!) });
  }
  return files;
}
async function only(page: Page) {
  const files = await downloads(page);
  expect(files).toHaveLength(1);
  return files[0];
}

interface SeenText { str: string; x: number; y: number; width: number; upright: boolean; }
interface SeenPage { width: number; height: number; rotation: number; texts: SeenText[]; text: string; }
/** Pages as a viewer shows them: size after rotation and crop, and each text run's on-screen baseline position. */
async function seen(bytes: Buffer): Promise<SeenPage[]> {
  const task = getDocument({ data: new Uint8Array(bytes), standardFontDataUrl });
  const doc = await task.promise;
  const pages: SeenPage[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const texts = content.items.filter(item => 'str' in item && item.str.trim()).map(item => {
      const run = item as { str: string; transform: number[]; width: number };
      const m = Util.transform(viewport.transform, run.transform);
      return { str: run.str, x: m[4], y: m[5], width: run.width, upright: m[0] > 0 && Math.abs(m[1]) < 1e-6 };
    });
    pages.push({ width: viewport.width, height: viewport.height, rotation: page.rotate, texts, text: texts.map(t => t.str).join(' ') });
  }
  await task.destroy();
  return pages;
}
const find = (page: SeenPage, str: string) => { const found = page.texts.find(t => t.str === str); expect(found, `"${str}" on the page`).toBeTruthy(); return found!; };

/** Renders one page as a viewer would (annotations included) and returns an RGB sampler in on-screen points. */
async function render(bytes: Buffer, pageNumber: number, scale = 1) {
  const task = getDocument({ data: new Uint8Array(bytes), standardFontDataUrl });
  const doc = await task.promise;
  const page = await doc.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const { canvas, context } = (doc as unknown as { canvasFactory: { create(w: number, h: number): { canvas: { width: number; height: number }; context: CanvasRenderingContext2D } } }).canvasFactory.create(Math.ceil(viewport.width), Math.ceil(viewport.height));
  await page.render({ canvasContext: context, viewport, canvas } as never).promise;
  const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
  await task.destroy();
  const pixel = (x: number, y: number) => { const i = (Math.floor(y * scale) * canvas.width + Math.floor(x * scale)) * 4; return [data[i], data[i + 1], data[i + 2]]; };
  /** Counts pixels in an on-screen box that match a test. */
  const count = (x1: number, y1: number, x2: number, y2: number, match: (rgb: number[]) => boolean) => {
    let hits = 0;
    for (let y = Math.max(0, y1); y < Math.min(viewport.height, y2); y += 1 / scale) for (let x = Math.max(0, x1); x < Math.min(viewport.width, x2); x += 1 / scale) if (match(pixel(x, y))) hits++;
    return hits;
  };
  return { width: viewport.width, height: viewport.height, pixel, count };
}
const ink = ([r, g, b]: number[]) => b > 70 && b - r > 40 && r < 110;
const near = (actual: number[], wanted: number[], tolerance = 24) => actual.every((v, i) => Math.abs(v - wanted[i]) <= tolerance);

test('merge keeps every page in the chosen order, rotation included, and previews the result', async ({ page }) => {
  await open(page, 'pdf/merge', ['one.pdf', 'two.pdf', { name: 'तीन-rotated.pdf', mimeType: 'application/pdf', buffer: await readFile(fixture('rotated.pdf')) }]);
  await page.getByRole('button', { name: 'Move two.pdf up' }).click();
  await run(page, 'Merge PDF');
  await expect(page.locator('.output-file img')).toBeVisible();
  const merged = await only(page);
  expect(merged.name).toBe('two-merged.pdf');
  const pages = await seen(merged.bytes);
  expect(pages.map(p => p.text)).toEqual(['PRIVATE_FIXTURE_two_0', 'PRIVATE_FIXTURE_two_1', 'PRIVATE_FIXTURE_two_2', 'PRIVATE_FIXTURE_one_0', 'PRIVATE_FIXTURE_one_1', 'ROTATED PAGE', 'LANDSCAPE PAGE', 'OFFSET PAGE']);
  expect(pages[5].rotation).toBe(90);
  expect([Math.round(pages[7].width), Math.round(pages[7].height)]).toEqual([400, 600]);
});

test('merge asks for a second file, and reports a password-protected PDF clearly', async ({ page }) => {
  await open(page, 'pdf/merge', ['one.pdf']);
  await fails(page, 'Merge PDF', 'Select at least two PDFs to merge.');
  // Make a protected PDF with the Protect PDF tool, then merge it.
  await open(page, 'pdf/protect', ['two.pdf']);
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill('secret-123');
  await page.getByRole('textbox', { name: 'Confirm password', exact: true }).fill('secret-123');
  await run(page, 'Protect PDF');
  const locked = await only(page);
  await open(page, 'pdf/merge', ['one.pdf', { name: 'locked.pdf', mimeType: 'application/pdf', buffer: locked.bytes }]);
  // Recognised before pdf-lib parses it, so no parser warnings reach the console.
  await fails(page, 'Merge PDF', 'password protected');
});

test('split extracts ranges in order, every page, and chunks', async ({ page }) => {
  await open(page, 'pdf/split', ['two.pdf']);
  await page.getByRole('textbox', { name: 'Page ranges (blank for all)', exact: true }).fill('3, 1');
  await run(page, 'Split PDF');
  const selected = await only(page);
  expect(selected.name).toBe('two-selected-pages.pdf');
  expect((await seen(selected.bytes)).map(p => p.text)).toEqual(['PRIVATE_FIXTURE_two_2', 'PRIVATE_FIXTURE_two_0']);

  await open(page, 'pdf/split', ['two.pdf']);
  await page.getByLabel('Split mode').selectOption('every');
  await run(page, 'Split PDF');
  const every = await downloads(page);
  expect(every.map(f => f.name)).toEqual(['two-page-1.pdf', 'two-page-2.pdf', 'two-page-3.pdf']);
  for (const [i, file] of every.entries()) expect((await seen(file.bytes)).map(p => p.text)).toEqual([`PRIVATE_FIXTURE_two_${i}`]);

  await open(page, 'pdf/split', ['two.pdf']);
  await page.getByLabel('Split mode').selectOption('chunks');
  await expect(page.getByLabel('Pages per file')).toHaveValue('2');
  await run(page, 'Split PDF');
  const chunks = await downloads(page);
  expect(chunks.map(f => f.name)).toEqual(['two-pages-1-2.pdf', 'two-pages-3-3.pdf']);
  expect((await seen(chunks[0].bytes)).length).toBe(2);
  expect((await seen(chunks[1].bytes)).length).toBe(1);
});

test('split explains bad page ranges and stays usable', async ({ page }) => {
  await open(page, 'pdf/split', ['two.pdf']);
  const ranges = page.getByRole('textbox', { name: 'Page ranges (blank for all)', exact: true });
  await ranges.fill('2-9');
  await fails(page, 'Split PDF', 'Page ranges must be between 1 and 3.');
  await ranges.fill('3-1');
  await fails(page, 'Split PDF', 'Write each range from low to high, such as 1-3.');
  await ranges.fill('two');
  await fails(page, 'Split PDF', 'Enter page ranges such as 1-3, 6, 9-12.');
  await ranges.fill('2');
  await run(page, 'Split PDF');
  expect((await seen((await only(page)).bytes)).map(p => p.text)).toEqual(['PRIVATE_FIXTURE_two_1']);
});

test('rotate turns only the chosen pages, adding to existing rotation', async ({ page }) => {
  for (const [angle, expectation] of [['90', [180, 90, 0]], ['270', [0, 270, 0]], ['180', [270, 180, 0]]] as const) {
    await open(page, 'pdf/rotate', ['rotated.pdf']);
    await page.getByRole('textbox', { name: 'Page ranges (blank for all)', exact: true }).fill(angle === '270' ? '1,2' : '1-2');
    await page.getByLabel('Rotation').selectOption(angle);
    await run(page, 'Rotate PDF');
    const rotated = await only(page);
    expect(rotated.name).toBe('rotated-rotated.pdf');
    expect((await seen(rotated.bytes)).map(p => p.rotation)).toEqual(expectation);
  }
});

test('compress to size: common size chips, already small files and the no-images option', async ({ page }) => {
  await open(page, 'pdf/compress-to-size', ['scan.pdf']);
  await page.getByRole('button', { name: '500 KB' }).click();
  await expect(page.getByLabel('Target size (KB)')).toHaveValue('500');
  await run(page, 'Compress PDF to Size');
  const fitted = await only(page);
  expect(fitted.name).toBe('scan-under-500kb.pdf');
  // Lands close under the limit instead of throwing quality away.
  expect(fitted.bytes.length).toBeLessThanOrEqual(500 * 1024);
  expect(fitted.bytes.length).toBeGreaterThan(0.85 * 500 * 1024);
  expect((await seen(fitted.bytes)).map(p => p.text)).toEqual(['SELECTABLE SCAN TEXT 1', 'SELECTABLE SCAN TEXT 2']);

  await open(page, 'pdf/compress-to-size', ['scan.pdf']);
  await page.getByRole('button', { name: '1 MB' }).click();
  await run(page, 'Compress PDF to Size');
  const loose = await only(page);
  expect(loose.bytes.length).toBeLessThanOrEqual(1024 * 1024);
  expect(loose.bytes.length).toBeGreaterThan(0.85 * 1024 * 1024);

  await open(page, 'pdf/compress-to-size', ['scan-lossless.pdf']);
  await page.getByLabel('Target size (KB)').fill('300');
  await run(page, 'Compress PDF to Size');
  await expect(page.getByText('Pages converted to images. The PDF had no selectable text, so none was lost.')).toBeVisible();
  const rasterized = await only(page);
  expect(rasterized.bytes.length).toBeLessThanOrEqual(300 * 1024);
  expect(rasterized.bytes.length).toBeGreaterThan(0.85 * 300 * 1024);

  await open(page, 'pdf/compress-to-size', ['one.pdf']);
  await run(page, 'Compress PDF to Size');
  expect((await only(page)).bytes.equals(await readFile(fixture('one.pdf')))).toBe(true);

  await open(page, 'pdf/compress-to-size', ['scan-lossless.pdf']);
  await page.getByLabel('Target size (KB)').fill('100');
  await page.getByLabel('If needed, turn pages into images').uncheck();
  await fails(page, 'Compress PDF to Size', 'Allow converting pages to images, or split it into smaller parts.');
});

test('sign draws the signature on the last page, bottom right, and needs a signature first', async ({ page }) => {
  await open(page, 'pdf/sign', ['two.pdf']);
  await expect(page.getByLabel('Sign on')).toHaveValue('last');
  await fails(page, 'Sign PDF', 'Draw or upload your signature first.');
  const pad = page.getByRole('img', { name: 'Signature drawing area' });
  const box = (await pad.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.7);
  await page.mouse.down();
  for (let step = 1; step <= 20; step++) await page.mouse.move(box.x + box.width * (0.1 + step * 0.04), box.y + box.height * (0.7 - Math.sin(step / 3) * 0.4));
  await page.mouse.up();
  await expect(page.getByText('Signature ready.')).toBeVisible();
  await run(page, 'Sign PDF');
  const signed = await only(page);
  expect(signed.name).toBe('two-signed.pdf');
  // two.pdf pages are 300 x 200 pt. 30% width = 90 pt, 36 pt from the right and bottom edges.
  const last = await render(signed.bytes, 3, 2);
  expect(last.count(174, 0, 264, 164, ink)).toBeGreaterThan(40);
  expect(last.count(0, 0, 170, 200, ink)).toBe(0);
  expect((await render(signed.bytes, 1, 2)).count(0, 0, 300, 200, ink)).toBe(0);
});

test('sign places an uploaded signature upright on every page, rotated and offset pages too', async ({ page }) => {
  await open(page, 'pdf/sign', ['rotated.pdf']);
  await page.getByLabel('Upload an image').setInputFiles(fixture('signature.png'));
  await expect(page.getByText('Signature ready.')).toBeVisible();
  await page.getByLabel('Sign on').selectOption('all');
  await page.getByLabel('Position').selectOption('top-left');
  await page.getByLabel('Width (% of page width)').fill('40');
  await run(page, 'Sign PDF');
  const signed = (await only(page)).bytes;
  for (const n of [1, 2, 3]) {
    const view = await render(signed, n);
    const width = view.width * 0.4;
    // Ink inside the top-left signature box and nowhere in the lower half of the page.
    expect(view.count(36, 36, 36 + width, 36 + width / 2, ink), `page ${n}`).toBeGreaterThan(50);
    expect(view.count(0, view.height / 2, view.width, view.height, ink), `page ${n}`).toBe(0);
    // The stroke rises to the right in the original image, so the right half of the box holds ink near its top.
    expect(view.count(36 + width / 2, 36, 36 + width, 36 + width / 8, ink), `page ${n}`).toBeGreaterThan(0);
  }

  await open(page, 'pdf/sign', ['two.pdf']);
  await page.getByLabel('Upload an image').setInputFiles(fixture('signature.png'));
  await page.getByLabel('Sign on').selectOption('custom');
  await page.getByLabel('Page number').fill('7');
  await fails(page, 'Sign PDF', 'Choose a page between 1 and 3.');
});

test('flatten burns fields and annotations into the page and keeps links', async ({ page }) => {
  await open(page, 'pdf/flatten', ['form.pdf']);
  await run(page, 'Flatten PDF');
  const flat = await only(page);
  expect(flat.name).toBe('form-flattened.pdf');
  const doc = await PDFDocument.load(flat.bytes);
  expect(doc.catalog.get(PDFName.of('AcroForm'))).toBeUndefined();
  const annots = doc.getPages().map(p => p.node.Annots()?.asArray() ?? []);
  expect(annots[0]).toHaveLength(0);
  expect(annots[1]).toHaveLength(1);
  for (const ref of annots.flat()) expect(ref instanceof PDFRef ? doc.context.lookup(ref) : ref).toBeDefined();
  const pages = await seen(flat.bytes);
  expect(pages[0].text).toContain('Filled by hand');
  expect(pages[0].text).toContain('Pune');
  expect(pages[1].text).toContain('STAMPED NOTE');
  expect(pages[1].text).not.toContain('HIDDEN NOTE');
  // The stamp's pink fill is now page content at its original place (Rect 50,600 - 250,640 on an 842 pt page).
  expect(near((await render(flat.bytes, 2)).pixel(150, 842 - 630), [255, 204, 204])).toBe(true);
});

test('flatten explains when there is nothing to flatten', async ({ page }) => {
  await open(page, 'pdf/flatten', ['two.pdf']);
  await fails(page, 'Flatten PDF', 'This PDF has no form fields or annotations to flatten.');
});

test('crop trims the edges as seen, on rotated and offset pages', async ({ page }) => {
  const before = await seen(await readFile(fixture('rotated.pdf')));
  await open(page, 'pdf/crop', ['rotated.pdf']);
  await page.getByLabel('Trim from top (mm)').fill('10');
  await page.getByLabel('Trim from left (mm)').fill('5');
  await page.getByLabel('Trim from right (mm)').fill('3');
  await run(page, 'Crop PDF');
  const cropped = await only(page);
  expect(cropped.name).toBe('rotated-cropped.pdf');
  const after = await seen(cropped.bytes);
  for (const [i, label] of ['ROTATED PAGE', 'LANDSCAPE PAGE', 'OFFSET PAGE'].entries()) {
    expect(after[i].width).toBeCloseTo(before[i].width - 8 * MM, 1);
    expect(after[i].height).toBeCloseTo(before[i].height - 10 * MM, 1);
    expect(find(after[i], label).x).toBeCloseTo(find(before[i], label).x - 5 * MM, 1);
    expect(find(after[i], label).y).toBeCloseTo(find(before[i], label).y - 10 * MM, 1);
  }
});

test('crop needs a margin and rejects margins larger than the page', async ({ page }) => {
  await open(page, 'pdf/crop', ['two.pdf']);
  await fails(page, 'Crop PDF', 'Enter how much to trim from at least one edge.');
  await page.getByLabel('Trim from top (mm)').fill('40');
  await page.getByLabel('Trim from bottom (mm)').fill('40');
  await fails(page, 'Crop PDF', 'The margins are larger than page 1, which is 106 by 71 mm.');
});

test('image to PDF: A4 pages that follow each image, EXIF orientation, WebP, AVIF and transparency', async ({ page }) => {
  await open(page, 'pdf/image-to-pdf', ['photo-exif6.jpg', 'photo.webp', 'photo.avif', 'transparent.png']);
  await expect(page.getByLabel('Page size')).toHaveValue('a4');
  await page.getByRole('button', { name: 'Move photo.avif up' }).click();
  await run(page, 'Image to PDF');
  const pdf = await only(page);
  expect(pdf.name).toBe('photo-exif6-from-images.pdf');
  const pages = await seen(pdf.bytes);
  expect(pages.map(p => [Math.round(p.width), Math.round(p.height)])).toEqual([[595, 842], [842, 595], [842, 595], [842, 595]]);
  // The phone photo is stored sideways (red left, blue right) with EXIF orientation 6: upright it is red above blue.
  const photo = await render(pdf.bytes, 1, 0.5);
  expect(near(photo.pixel(297, 250), [255, 0, 0], 40)).toBe(true);
  expect(near(photo.pixel(297, 600), [0, 0, 255], 40)).toBe(true);
  // WebP and AVIF decode to the same green and yellow photo.
  for (const n of [2, 3]) {
    const view = await render(pdf.bytes, n, 0.5);
    expect(near(view.pixel(421, 297), [255, 235, 59], 40)).toBe(true);
    expect(near(view.pixel(100, 297), [47, 125, 50], 40)).toBe(true);
  }
});

test('image to PDF: original size, no margin, cover and background color', async ({ page }) => {
  await open(page, 'pdf/image-to-pdf', ['transparent.png', 'photo.webp']);
  await page.getByLabel('Page size').selectOption('original');
  await page.getByLabel('Margin').selectOption('0');
  await page.getByLabel('Background color').fill('#00ff00');
  await run(page, 'Image to PDF');
  let pdf = (await only(page)).bytes;
  expect((await seen(pdf)).map(p => [Math.round(p.width), Math.round(p.height)])).toEqual([[300, 200], [320, 240]]);
  const transparent = await render(pdf, 1);
  expect(near(transparent.pixel(20, 20), [0, 255, 0])).toBe(true);
  expect(near(transparent.pixel(150, 100), [0, 0, 0])).toBe(true);

  await open(page, 'pdf/image-to-pdf', ['photo.webp']);
  await page.getByLabel('Page size').selectOption('letter');
  await page.getByLabel('Image fit').selectOption('cover');
  await page.getByLabel('Margin').selectOption('36');
  await page.getByLabel('Background color').fill('#0000ff');
  await run(page, 'Image to PDF');
  pdf = (await only(page)).bytes;
  const cover = await render(pdf, 1, 0.5);
  expect([Math.round(cover.width * 2), Math.round(cover.height * 2)]).toEqual([792, 612]);
  // Cover fills the area inside the margin with the photo and leaves the margin in the background color.
  expect(near(cover.pixel(40, 40), [47, 125, 50], 40)).toBe(true);
  expect(near(cover.pixel(10, 10), [0, 0, 255], 40)).toBe(true);
});

test('image to PDF rejects files that are not images', async ({ page }) => {
  await page.goto('/pdf/image-to-pdf');
  await page.getByLabel('Select files', { exact: true }).setInputFiles({ name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not really a jpeg') });
  await expect(page.getByRole('alert')).toContainText('UNSUPPORTED_FORMAT');
  await page.getByRole('button', { name: 'Clear files' }).click();
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('one.pdf'));
  await expect(page.getByRole('alert')).toContainText('UNSUPPORTED_FORMAT');
});

test('add blank pages at the start, after a page and to several files', async ({ page }) => {
  await open(page, 'pdf/add-blank-pages', ['rotated.pdf']);
  await page.getByLabel('Insert position').selectOption('start');
  await run(page, 'Add Blank Pages');
  let pages = await seen((await only(page)).bytes);
  expect(pages.map(p => p.text)).toEqual(['', 'ROTATED PAGE', 'LANDSCAPE PAGE', 'OFFSET PAGE']);
  expect([pages[0].rotation, Math.round(pages[0].width), Math.round(pages[0].height)]).toEqual([90, 842, 595]);

  await open(page, 'pdf/add-blank-pages', ['rotated.pdf']);
  await page.getByLabel('Insert position').selectOption('after');
  await page.getByLabel('After page number').fill('2');
  await page.getByLabel('Number of blank pages').fill('2');
  await page.getByLabel('Page size').selectOption('letter');
  await run(page, 'Add Blank Pages');
  pages = await seen((await only(page)).bytes);
  expect(pages.map(p => p.text)).toEqual(['ROTATED PAGE', 'LANDSCAPE PAGE', '', '', 'OFFSET PAGE']);
  expect([Math.round(pages[2].width), Math.round(pages[2].height), pages[2].rotation]).toEqual([612, 792, 0]);

  await open(page, 'pdf/add-blank-pages', ['one.pdf', 'two.pdf']);
  await run(page, 'Add Blank Pages');
  const files = await downloads(page);
  expect(files.map(f => f.name)).toEqual(['one-blank-pages.pdf', 'two-blank-pages.pdf']);
  expect((await seen(files[0].bytes)).map(p => p.text)).toEqual(['PRIVATE_FIXTURE_one_0', 'PRIVATE_FIXTURE_one_1', '']);
  expect((await seen(files[1].bytes)).length).toBe(4);

  await open(page, 'pdf/add-blank-pages', ['two.pdf']);
  await page.getByLabel('Insert position').selectOption('after');
  await page.getByLabel('After page number').fill('9');
  await fails(page, 'Add Blank Pages', 'two.pdf has 3 pages. Choose a page between 1 and 3.');
});

test('add text lands upright at the same spot on every kind of page', async ({ page }) => {
  await open(page, 'pdf/add-text-images', ['rotated.pdf']);
  await page.getByLabel('Text', { exact: true }).fill('HELLO STAMP');
  await page.getByLabel('Font size (pt)').fill('20');
  await page.getByLabel('From left edge (pt)').fill('60');
  await page.getByLabel('From top edge (pt)').fill('40');
  await run(page, 'Add Text/Images to PDF');
  const edited = await only(page);
  expect(edited.name).toBe('rotated-edited.pdf');
  for (const seenPage of await seen(edited.bytes)) {
    const stamp = find(seenPage, 'HELLO STAMP');
    expect(stamp.upright).toBe(true);
    expect(stamp.x).toBeCloseTo(60, 0);
    // Baseline sits one cap height (Helvetica ascent at 20 pt is 14.4 pt) below the top of the text box.
    expect(stamp.y).toBeCloseTo(40 + 14.4, 0);
  }
});

test('add an image to chosen pages, and explain missing text or unsupported characters', async ({ page }) => {
  await open(page, 'pdf/add-text-images', ['two.pdf']);
  await fails(page, 'Add Text/Images to PDF', 'Type the text to add.');
  await page.getByLabel('Text', { exact: true }).fill('Price ₹ 500');
  await fails(page, 'Add Text/Images to PDF', 'The built-in font cannot show ₹.');
  await page.getByLabel('Text', { exact: true }).fill('Fine');
  await page.getByLabel('From left edge (pt)').fill('400');
  await fails(page, 'Add Text/Images to PDF', 'That position is outside page 1, which is 300 by 200 pt.');

  await open(page, 'pdf/add-text-images', ['two.pdf']);
  await page.getByLabel('What to add').selectOption('image');
  await page.getByLabel('Image', { exact: true }).setInputFiles(fixture('signature.png'));
  await page.getByLabel('Pages (blank for all)').fill('2');
  await page.getByLabel('Image width (pt)').fill('120');
  await page.getByLabel('From left edge (pt)').fill('10');
  await page.getByLabel('From top edge (pt)').fill('10');
  await run(page, 'Add Text/Images to PDF');
  const edited = (await only(page)).bytes;
  expect((await render(edited, 1, 2)).count(0, 0, 300, 200, ink)).toBe(0);
  const second = await render(edited, 2, 2);
  expect(second.count(10, 10, 130, 50, ink)).toBeGreaterThan(40);
  expect(second.count(140, 0, 300, 200, ink)).toBe(0);
});

test('headers and footers: page numbers by default, alignment, rotated and offset pages', async ({ page }) => {
  await open(page, 'pdf/headers-footers', ['rotated.pdf']);
  await expect(page.getByRole('textbox', { name: 'Footer' })).toHaveValue('Page {n} of {total}');
  await expect(page.getByLabel('Alignment')).toHaveValue('center');
  await page.getByLabel('Header').fill('CONFIDENTIAL');
  await run(page, 'Headers and Footers');
  const result = await only(page);
  expect(result.name).toBe('rotated-headers-footers.pdf');
  for (const [i, seenPage] of (await seen(result.bytes)).entries()) {
    const header = find(seenPage, 'CONFIDENTIAL');
    const footer = find(seenPage, `Page ${i + 1} of 3`);
    for (const line of [header, footer]) {
      expect(line.upright).toBe(true);
      expect(line.x + line.width / 2).toBeCloseTo(seenPage.width / 2, 0);
    }
    expect(header.y).toBeGreaterThan(28);
    expect(header.y).toBeLessThan(40);
    expect(footer.y).toBeCloseTo(seenPage.height - 28, 0);
  }

  await open(page, 'pdf/headers-footers', ['two.pdf']);
  await page.getByRole('textbox', { name: 'Footer' }).fill('{n}/{total}');
  await page.getByLabel('Alignment').selectOption('right');
  await page.getByLabel('Font size (pt)').fill('12');
  await run(page, 'Headers and Footers');
  const right = await seen((await only(page)).bytes);
  const label = find(right[2], '3/3');
  expect(label.x + label.width).toBeCloseTo(300 - 28, 0);
  expect(right[2].text).toBe('PRIVATE_FIXTURE_two_2 3/3');
});

test('headers and footers need some text', async ({ page }) => {
  await open(page, 'pdf/headers-footers', ['two.pdf']);
  await page.getByRole('textbox', { name: 'Footer' }).fill('');
  await fails(page, 'Headers and Footers', 'Type a header, a footer or both.');
});

test('export options: a flattened copy and a real grayscale copy', async ({ page }) => {
  await open(page, 'pdf/export-options', ['form.pdf']);
  await expect(page.getByLabel('Export as')).toHaveValue('flatten');
  await run(page, 'PDF Export Options');
  const flat = await only(page);
  expect(flat.name).toBe('form-flattened.pdf');
  expect((await PDFDocument.load(flat.bytes)).catalog.get(PDFName.of('AcroForm'))).toBeUndefined();
  expect((await seen(flat.bytes))[1].text).toContain('STAMPED NOTE');

  await open(page, 'pdf/export-options', ['scan.pdf']);
  await page.getByLabel('Export as').selectOption('grayscale');
  await expect(page.locator('.settings').getByText('Text is no longer selectable.')).toBeVisible();
  await run(page, 'PDF Export Options');
  await expect(page.getByText('Pages converted to grayscale images')).toBeVisible();
  const gray = await only(page);
  expect(gray.name).toBe('scan-grayscale.pdf');
  const pages = await seen(gray.bytes);
  expect(pages.map(p => [Math.round(p.width), Math.round(p.height)])).toEqual([[595, 842], [595, 842]]);
  const view = await render(gray.bytes, 1, 0.5);
  const original = await render(await readFile(fixture('scan.pdf')), 1, 0.5);
  let colorful = 0;
  for (let y = 20; y < 820; y += 40) for (let x = 20; x < 580; x += 40) {
    const [r, g, b] = view.pixel(x, y);
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(6);
    const [or, og, ob] = original.pixel(x, y);
    if (Math.max(or, og, ob) - Math.min(or, og, ob) > 60) colorful++;
  }
  expect(colorful).toBeGreaterThan(20);
});

const pages: [string, string, string[]][] = [
  ['pdf/merge', 'Merge PDF', ['one.pdf', 'two.pdf']], ['pdf/split', 'Split PDF', ['two.pdf']], ['pdf/rotate', 'Rotate PDF', ['two.pdf']],
  ['pdf/compress-to-size', 'Compress PDF to Size', ['scan.pdf']], ['pdf/sign', 'Sign PDF', ['two.pdf']], ['pdf/flatten', 'Flatten PDF', ['form.pdf']],
  ['pdf/crop', 'Crop PDF', ['two.pdf']], ['pdf/image-to-pdf', 'Image to PDF', ['photo.webp']], ['pdf/add-blank-pages', 'Add Blank Pages', ['two.pdf']],
  ['pdf/add-text-images', 'Add Text/Images to PDF', ['two.pdf']], ['pdf/headers-footers', 'Headers and Footers', ['two.pdf']], ['pdf/export-options', 'PDF Export Options', ['form.pdf']],
];
for (const [slug, name, files] of pages) test(`${slug} fits desktop and phone screens before and after processing`, async ({ page }) => {
  const shots = test.info().outputPath();
  for (const [width, height] of [[1280, 800], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await open(page, slug, files);
    if (slug === 'pdf/sign') await page.getByLabel('Upload an image').setInputFiles(fixture('signature.png'));
    if (slug === 'pdf/crop') await page.getByLabel('Trim from top (mm)').fill('5');
    if (slug === 'pdf/add-text-images') await page.getByLabel('Text', { exact: true }).fill('Hello');
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: path.join(shots, `${width}-before.png`), fullPage: true });
    await run(page, name);
    await expect(page.locator('.output-file img').first()).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: path.join(shots, `${width}-after.png`), fullPage: true });
  }
});

test('empty, corrupted and truncated PDFs show a clear message and leave the page usable', async ({ page }) => {
  for (const slug of ['pdf/sign', 'pdf/crop', 'pdf/headers-footers', 'pdf/export-options']) {
    await page.goto('/' + slug);
    await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('empty.pdf'));
    await expect(page.getByRole('alert')).toContainText('empty file');
    await page.getByRole('button', { name: 'Clear files' }).click();
    await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('corrupted.pdf'));
    await expect(page.getByRole('alert')).toContainText('UNSUPPORTED_FORMAT');
  }
  const whole = await readFile(fixture('two.pdf'));
  await open(page, 'pdf/rotate', [{ name: 'cut-short.pdf', mimeType: 'application/pdf', buffer: whole.subarray(0, 400) }]);
  // pdf-lib reports what it skips while reading the damaged file; the selected-file thumbnail fails without a console error.
  expected.push('Failed to parse', 'Invalid object ref', 'Trying to parse invalid object');
  await fails(page, 'Rotate PDF', 'couldn’t process this file');
  await page.getByRole('button', { name: 'Clear files' }).click();
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('two.pdf'));
  await run(page, 'Rotate PDF');
});

test('a 120 page document: headers on every page, and a clear limit when pages must become images', async ({ page }) => {
  await open(page, 'pdf/headers-footers', ['long.pdf']);
  await run(page, 'Headers and Footers');
  const pages = await seen((await only(page)).bytes);
  expect(pages).toHaveLength(120);
  expect(pages[119].text).toBe('LONG PAGE 120 Page 120 of 120');

  await open(page, 'pdf/compress-to-size', ['long.pdf']);
  await page.getByLabel('Target size (KB)').fill('10');
  await fails(page, 'Compress PDF to Size', 'This PDF has 120 pages. Converting pages to images works up to 100 pages, so split it first.');
});

test('merge keeps fillable form fields, their values and their pages, and keeps two copies apart', async ({ page }) => {
  await open(page, 'pdf/merge', ['two.pdf', 'form.pdf']);
  await run(page, 'Merge PDF');
  const merged = await only(page);
  const doc = await PDFDocument.load(merged.bytes);
  const form = doc.getForm();
  expect(form.getFields().map(f => f.getName())).toEqual(['name', 'agree', 'city']);
  expect(form.getTextField('name').getText()).toBe('Filled by hand');
  expect(form.getCheckBox('agree').isChecked()).toBe(true);
  expect(form.getDropdown('city').getSelected()).toEqual(['Pune']);
  // Each widget points at the page it sits on, which is the fourth page of the merged file.
  const formPage = doc.getPages()[3];
  for (const field of form.getFields()) for (const widget of field.acroField.getWidgets()) expect(widget.P()).toBe(formPage.ref);
  // A viewer sees fillable fields, and filling one works.
  form.getTextField('name').setText('Typed after merging');
  expect((await PDFDocument.load(await doc.save())).getForm().getTextField('name').getText()).toBe('Typed after merging');
  // A viewer finds the three widgets, with their values, on the form page.
  const task = getDocument({ data: new Uint8Array(merged.bytes), standardFontDataUrl });
  const widgets = (await (await (await task.promise).getPage(4)).getAnnotations()) as { fieldName: string; fieldValue: unknown }[];
  expect(widgets.map(w => [w.fieldName, w.fieldValue])).toEqual([['name', 'Filled by hand'], ['agree', 'Yes'], ['city', ['Pune']]]);
  await task.destroy();

  await open(page, 'pdf/merge', ['form.pdf', 'form.pdf']);
  await run(page, 'Merge PDF');
  const twice = (await PDFDocument.load((await only(page)).bytes)).getForm();
  expect(twice.getFields().map(f => f.getName())).toEqual(['name', 'agree', 'city', 'name (2)', 'agree (2)', 'city (2)']);
  expect(twice.getTextField('name (2)').getText()).toBe('Filled by hand');
});

test('flatten draws sticky notes and highlights that have no appearance of their own', async ({ page }) => {
  await open(page, 'pdf/flatten', ['sticky-note.pdf']);
  await run(page, 'Flatten PDF');
  await expect(page.getByText('1 sticky note is now an icon on the page. Its comment text is not part of the page.')).toBeVisible();
  const note = await only(page);
  expect((await PDFDocument.load(note.bytes)).getPage(0).node.Annots()?.size() ?? 0).toBe(0);
  // The note icon is drawn in the note's own colour where the note was (Rect 400,700 - 420,720 on an 842 pt page).
  expect(near((await render(note.bytes, 1, 2)).pixel(403, 842 - 717), [255, 217, 51])).toBe(true);

  await open(page, 'pdf/flatten', ['highlight-no-appearance.pdf']);
  await run(page, 'Flatten PDF');
  const highlight = await only(page);
  expect((await PDFDocument.load(highlight.bytes)).getPage(0).node.Annots()?.size() ?? 0).toBe(0);
  // Yellow above the letters, and the letters still show through it.
  expect(near((await render(highlight.bytes, 1, 2)).pixel(100, 842 - 719.5), [255, 255, 0])).toBe(true);
  expect((await seen(highlight.bytes))[0].text).toBe('REVIEWED PAGE');
});

test('compress to size says what happened: unchanged, text kept, or pages turned into images', async ({ page }) => {
  await page.goto('/pdf/compress-to-200kb');
  await expect(page.getByText('only if you allow it')).toHaveCount(0);
  await expect(page.getByText('This is on by default').first()).toBeVisible();

  await open(page, 'pdf/compress-to-size', ['one.pdf']);
  await run(page, 'Compress PDF to Size');
  await expect(page.getByText('Already under 200 KB, returned unchanged')).toBeVisible();

  // A scan has no text to lose, so the result does not claim any was lost.
  await open(page, 'pdf/compress-to-size', ['scan-lossless.pdf']);
  await page.getByLabel('Target size (KB)').fill('300');
  await run(page, 'Compress PDF to Size');
  await expect(page.getByText('Pages converted to images. The PDF had no selectable text, so none was lost.')).toBeVisible();

  // An OCR text layer is lost when pages become images, and the result says so.
  await open(page, 'pdf/compress-to-size', ['ocr-layer.pdf']);
  await page.getByLabel('Target size (KB)').fill('300');
  await run(page, 'Compress PDF to Size');
  await expect(page.getByText('Pages converted to images. The text layer was removed, so text is no longer selectable or searchable.')).toBeVisible();
  expect((await seen((await only(page)).bytes))[0].text).toBe('');
});

test('compress to size handles password-protected PDFs without parser noise', async ({ page }) => {
  await open(page, 'pdf/compress-to-size', ['protected.pdf']);
  await run(page, 'Compress PDF to Size');
  await expect(page.getByText('It is still password protected', { exact: false })).toBeVisible();
  expect((await only(page)).bytes.equals(await readFile(fixture('protected.pdf')))).toBe(true);

  await open(page, 'pdf/protect', ['scan.pdf']);
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill('secret-123');
  await page.getByRole('textbox', { name: 'Confirm password', exact: true }).fill('secret-123');
  await run(page, 'Protect PDF');
  const locked = await only(page);
  await open(page, 'pdf/compress-to-size', [{ name: 'locked-scan.pdf', mimeType: 'application/pdf', buffer: locked.bytes }]);
  await fails(page, 'Compress PDF to Size', 'Remove them with Unlock PDF first');
});

test('form photo presets stay under the maximum whether a portal counts 1000 or 1024 bytes per KB', async ({ page }) => {
  // The noisy scan fills any byte budget, so every result lands near the top of its range.
  for (const [slug, max, min] of [['image/photo-under-50kb', 50, 0], ['image/photo-under-20kb', 20, 0], ['image/ibps-declaration', 100, 50]] as const) {
    await open(page, slug, ['scan.jpg']);
    await run(page, 'Photo and Signature for Forms');
    const photo = await only(page);
    expect(photo.bytes.length, slug).toBeLessThanOrEqual(max * 1000);
    expect(photo.bytes.length, slug).toBeGreaterThanOrEqual(min * 1024);
    // Close under the limit, so the quality is not thrown away.
    expect(photo.bytes.length, slug).toBeGreaterThan(0.85 * max * 1000);
  }
});

test('the SSC photo page and its preset use the same name', async ({ page }) => {
  await open(page, 'image/ssc-photo', ['scan.jpg']);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('SSC Photo Resizer');
  await expect(page.getByRole('combobox', { name: 'Form preset' }).locator('option:checked')).toHaveText('SSC photo: 3.5×4.5 cm, 20-50 KB');
  await page.goto('/image/form-photo');
  await expect(page.getByRole('combobox', { name: 'Form preset' }).locator('option', { hasText: 'SSC GD' })).toHaveCount(0);
});
