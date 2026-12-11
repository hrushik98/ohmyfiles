import { test, expect, type Page } from '@playwright/test';
import { PDFDocument, PDFName, PDFRawStream, StandardFonts } from 'pdf-lib';
import { unzipSync } from 'fflate';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

// QA for the PDF reading, rendering and OCR tools: pdf-to-jpg, pdf-redact, pdf-compare, pdf-extract-images,
// pdf-extract-text, pdf-to-html and pdf-ocr. Every test opens the outputs and checks what is inside them.

const BASE = process.env.BASE_URL || 'http://localhost:4173';
const fixture = (name: string) => path.resolve('tests/fixtures', name);
let problems: string[] = [];

test.beforeEach(async ({ context, page }) => {
  await context.route('**/*', async route => { const r = route.request(); const url = new URL(r.url()); if (url.protocol === 'http:' || url.protocol === 'https:') { expect(url.origin).toBe(BASE); expect(r.method()).toBe('GET'); expect(r.postData()).toBeNull(); expect(url.search).toBe(''); } await route.continue(); });
  problems = [];
  page.on('console', message => { if (message.type() === 'error' || message.type() === 'warning') problems.push(`${message.type()}: ${message.text()}`); });
  page.on('pageerror', error => problems.push(`pageerror: ${error.message}`));
});
test.afterEach(() => { expect(problems).toEqual([]); });

async function open(page: Page, slug: string, files: string[]) {
  await page.goto('/pdf/' + slug);
  await page.getByLabel('Select files', { exact: true }).setInputFiles(files.map(fixture));
}
async function run(page: Page, button: string) {
  await page.getByRole('button', { name: button, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible({ timeout: 90000 });
}
/** Downloads every output with its own Download button and returns name and bytes. */
async function outputs(page: Page) {
  const buttons = page.locator('.output-file').getByRole('button', { name: 'Download', exact: true });
  const result: { name: string; bytes: Buffer }[] = [];
  for (let i = 0; i < await buttons.count(); i++) {
    const event = page.waitForEvent('download');
    await buttons.nth(i).click();
    const download = await event;
    result.push({ name: download.suggestedFilename(), bytes: await readFile((await download.path())!) });
  }
  return result;
}
async function failure(page: Page, button: string) {
  await page.getByRole('button', { name: button, exact: true }).click();
  const alert = page.getByRole('alert');
  await expect(alert).toBeVisible({ timeout: 60000 });
  return alert;
}
async function pdfText(bytes: Uint8Array) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
  const doc = await task.promise;
  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) pages.push((await (await doc.getPage(n)).getTextContent()).items.map(item => 'str' in item ? item.str : '').join(' ').replace(/\s+/g, ' ').trim());
  await task.destroy();
  return pages;
}
/** Decodes an image in the browser and returns its size and the RGBA of the given points (fractions of the image). */
async function pixels(page: Page, bytes: Buffer, type: string, points: [number, number][] = []) {
  return page.evaluate(async ({ data, type, points }) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type }));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    context.drawImage(bitmap, 0, 0);
    return { width: bitmap.width, height: bitmap.height, at: points.map(([x, y]) => Array.from(context.getImageData(Math.floor(x * bitmap.width), Math.floor(y * bitmap.height), 1, 1).data)) };
  }, { data: bytes.toString('base64'), type, points });
}
const jfifDensity = (jpeg: Buffer) => ({ units: jpeg[13], x: jpeg.readUInt16BE(14), y: jpeg.readUInt16BE(16) });
async function noHorizontalOverflow(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test('PDF to JPG renders every page at each resolution, with rotation and print size', async ({ page }) => {
  for (const dpi of [72, 150, 300]) {
    await open(page, 'pdf-to-jpg', ['mixed.pdf']);
    await page.locator('.settings').getByLabel('Resolution').selectOption(String(dpi));
    await run(page, 'PDF to JPG');
    const files = await outputs(page);
    expect(files.map(file => file.name)).toEqual(['mixed-page-1.jpg', 'mixed-page-2.jpg', 'mixed-page-3.jpg']);
    const scale = dpi / 72;
    const sizes = await Promise.all(files.map(file => pixels(page, file.bytes, 'image/jpeg', [[0.5, 0.9]])));
    // Portrait A4, landscape A4, and a portrait page with /Rotate 90 that displays as landscape.
    expect(sizes.map(size => [size.width, size.height])).toEqual([[Math.ceil(595.28 * scale), Math.ceil(841.89 * scale)], [Math.ceil(841.89 * scale), Math.ceil(595.28 * scale)], [Math.ceil(841.89 * scale), Math.ceil(595.28 * scale)]]);
    expect(sizes[0].at[0].slice(0, 3).every(channel => channel > 245)).toBe(true);
    for (const file of files) expect(jfifDensity(file.bytes)).toEqual({ units: 1, x: dpi, y: dpi });
  }
  await noHorizontalOverflow(page);
});

test('PDF to JPG: a single page, a non-ASCII name and the default resolution', async ({ page }) => {
  await open(page, 'pdf-to-jpg', ['résumé ünïcode.pdf']);
  await expect(page.locator('.settings').getByLabel('Resolution')).toHaveValue('150');
  await run(page, 'PDF to JPG');
  const files = await outputs(page);
  expect(files[0].name).toBe('résumé ünïcode-page-1.jpg');
  expect(files).toHaveLength(3);
  await page.getByRole('button', { name: 'Process another' }).click();
  await open(page, 'pdf-to-jpg', ['one.pdf']);
  await run(page, 'PDF to JPG');
  expect((await pixels(page, (await outputs(page))[0].bytes, 'image/jpeg')).width).toBe(625);
});

test('every slice tool refuses a password-protected PDF with a clear message', async ({ page }) => {
  for (const [slug, button] of [['pdf-to-jpg', 'PDF to JPG'], ['redact', 'Redact PDF'], ['extract-images', 'Extract Images'], ['extract-text', 'Extract PDF Text'], ['to-html', 'PDF to HTML'], ['ocr', 'OCR PDF'], ['compare', 'Compare PDF']]) {
    await open(page, slug, slug === 'compare' ? ['encrypted.pdf', 'one.pdf'] : ['encrypted.pdf']);
    if (slug === 'redact') await expect(page.getByRole('alert')).toContainText('password protected');
    else if (slug === 'compare') await expect(page.locator('.pdf-compare').getByRole('alert')).toContainText('password protected');
    else await expect(await failure(page, button)).toContainText('password protected');
    await page.getByRole('button', { name: 'Clear files' }).click();
  }
});

test('every slice tool rejects corrupted, empty and non-PDF files before processing', async ({ page }) => {
  for (const slug of ['pdf-to-jpg', 'redact', 'compare', 'extract-images', 'extract-text', 'to-html', 'ocr']) {
    await open(page, slug, ['corrupted.pdf']);
    await expect(page.getByRole('alert')).toContainText('UNSUPPORTED_FORMAT');
    await page.getByRole('button', { name: 'Clear files' }).click();
    await open(page, slug, ['empty.pdf']);
    await expect(page.getByRole('alert')).toContainText('empty file');
    await page.getByRole('button', { name: 'Clear files' }).click();
    await open(page, slug, ['sample.txt']);
    await expect(page.getByRole('alert')).toContainText('UNSUPPORTED_FORMAT');
  }
});

test('a damaged PDF that passes the type check is explained, with a clean console', async ({ page }) => {
  const cut = { name: 'cut-short.pdf', mimeType: 'application/pdf', buffer: (await readFile(fixture('two.pdf'))).subarray(0, 400) };
  for (const [slug, button] of [['pdf-to-jpg', 'PDF to JPG'], ['extract-text', 'Extract PDF Text'], ['ocr', 'OCR PDF']]) {
    await page.goto('/pdf/' + slug);
    await page.getByLabel('Select files', { exact: true }).setInputFiles(cut);
    await expect(await failure(page, button)).toContainText('This PDF is damaged and cannot be opened');
  }
  await page.goto('/pdf/redact');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(cut);
  await expect(page.getByRole('alert')).toContainText('This PDF is damaged and cannot be opened');
});

test('OCR makes an English image searchable, at 300 DPI page size', async ({ page }) => {
  await open(page, 'ocr', ['ocr-text.png']);
  await expect(page.locator('.settings').getByLabel('Language')).toHaveValue('eng');
  await run(page, 'OCR PDF');
  const [file] = await outputs(page);
  expect(file.name).toBe('ocr-text-searchable.pdf');
  const doc = await PDFDocument.load(file.bytes);
  expect(doc.getPageCount()).toBe(1);
  expect(doc.getPage(0).getSize()).toEqual({ width: 1400 * 72 / 300, height: 340 * 72 / 300 });
  const [text] = await pdfText(file.bytes);
  expect(text).toContain('INVOICE NUMBER 4821');
  expect(text).toContain('Thank you for your order');
  await noHorizontalOverflow(page);
});

test('OCR keeps scanned PDF pages as they are and adds a text layer to each', async ({ page }) => {
  await open(page, 'ocr', ['ocr-scan.pdf']);
  await run(page, 'OCR PDF');
  const [file] = await outputs(page);
  const doc = await PDFDocument.load(file.bytes);
  expect(doc.getPages().map(p => p.getSize())).toEqual([{ width: 595.28, height: 841.89 }, { width: 595.28, height: 841.89 }]);
  const text = await pdfText(file.bytes);
  expect(text[0]).toMatch(/FIRST\s+SCANNED\s+PAGE/);
  // The fixture font differs between machines, so the last digit may be misread; the amount must still be found.
  expect(text[0]).toMatch(/125\d/);
  expect(text[1]).toMatch(/SECOND\s+SCANNED\s+PAGE/);
  // The original scan is kept byte for byte rather than re-rendered.
  const original = (await readFile(fixture('ocr-scan.pdf')));
  const sourceImages = (await PDFDocument.load(original)).context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFRawStream && o.dict.get(PDFName.of('Subtype')) === PDFName.of('Image')).map(([, o]) => Buffer.from((o as PDFRawStream).contents).toString('base64'));
  const outputImages = doc.context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFRawStream && o.dict.get(PDFName.of('Subtype')) === PDFName.of('Image')).map(([, o]) => Buffer.from((o as PDFRawStream).contents).toString('base64'));
  for (const image of sourceImages) expect(outputImages).toContain(image);
});

test('OCR reads French and Spanish with their accents', async ({ page }) => {
  for (const [name, language, words] of [['ocr-french.png', 'fra', ['château', 'élégant', 'forêt']], ['ocr-spanish.png', 'spa', ['niño', 'piña', 'Mañana']]] as const) {
    await open(page, 'ocr', [name]);
    await page.locator('.settings').getByLabel('Language').selectOption(language);
    await run(page, 'OCR PDF');
    const [text] = await pdfText((await outputs(page))[0].bytes);
    for (const word of words) expect(text).toContain(word);
    await page.getByRole('button', { name: 'Process another' }).click();
  }
});

test('OCR reads WebP images and turns sideways phone photos upright', async ({ page }) => {
  await open(page, 'ocr', ['ocr-text.webp']);
  await run(page, 'OCR PDF');
  expect((await pdfText((await outputs(page))[0].bytes))[0]).toMatch(/WEB[PF] RECEIPT 77/);
  await page.getByRole('button', { name: 'Process another' }).click();
  await open(page, 'ocr', ['ocr-photo-rotated.jpg']);
  await run(page, 'OCR PDF');
  const [file] = await outputs(page);
  const size = (await PDFDocument.load(file.bytes)).getPage(0).getSize();
  expect(size.width).toBeGreaterThan(size.height);
  expect((await pdfText(file.bytes))[0]).toMatch(/PHONE PHOTO 315\d/);
});

test('Extract Text keeps lines, handles several PDFs and both output modes', async ({ page }) => {
  await open(page, 'extract-text', ['mixed.pdf', 'résumé ünïcode.pdf']);
  await expect(page.locator('.settings').getByLabel('Output Mode')).toHaveValue('single');
  await run(page, 'Extract PDF Text');
  const files = await outputs(page);
  const expected = '--- Page 1 ---\nLine one of the portrait page\nLine two has café and naïve\nLine three ends here\n\n--- Page 2 ---\nLANDSCAPE PAGE TEXT\n\n--- Page 3 ---\nROTATED PAGE TEXT';
  expect(files.map(file => file.name)).toEqual(['mixed-text.txt', 'résumé ünïcode-text.txt']);
  for (const file of files) expect(file.bytes.toString('utf8')).toBe(expected);
  await page.getByRole('button', { name: 'Process another' }).click();
  await open(page, 'extract-text', ['mixed.pdf']);
  await page.locator('.settings').getByLabel('Output Mode').selectOption('zip');
  await run(page, 'Extract PDF Text');
  const [zip] = await outputs(page);
  expect(zip.name).toBe('mixed-text.zip');
  const entries = unzipSync(zip.bytes);
  expect(Object.keys(entries)).toEqual(['page-1.txt', 'page-2.txt', 'page-3.txt']);
  expect(Buffer.from(entries['page-1.txt']).toString('utf8')).toBe('Line one of the portrait page\nLine two has café and naïve\nLine three ends here');
  expect(Buffer.from(entries['page-3.txt']).toString('utf8')).toBe('ROTATED PAGE TEXT');
});

test('Extract Text points scans to OCR instead of returning empty pages', async ({ page }) => {
  await open(page, 'extract-text', ['ocr-scan.pdf']);
  await expect(await failure(page, 'Extract PDF Text')).toContainText('use OCR PDF');
});

test('PDF to HTML writes a self-contained page per PDF at the real page size', async ({ page }) => {
  await open(page, 'to-html', ['mixed.pdf', 'résumé ünïcode.pdf']);
  await run(page, 'PDF to HTML');
  const files = await outputs(page);
  expect(files.map(file => file.name)).toEqual(['mixed.html', 'résumé ünïcode.html']);
  const html = files[1].bytes.toString('utf8');
  expect(html).toContain('<meta charset="utf-8">');
  expect(html).toContain('<title>résumé ünïcode</title>');
  expect(html).not.toMatch(/https?:\/\//);
  await page.setContent(html);
  const images = await page.locator('img').evaluateAll(list => list.map(img => ({ width: img.getAttribute('width'), natural: (img as HTMLImageElement).naturalWidth, complete: (img as HTMLImageElement).complete })));
  expect(images.map(image => image.width)).toEqual(['794', '1123', '1123']);
  expect(images.every(image => image.complete && image.natural > 1000)).toBe(true);
});

test('PDF to HTML escapes the file name in the generated title', async ({ page }, testInfo) => {
  const name = testInfo.outputPath('<b>bold & "quotes".pdf');
  await (await import('node:fs/promises')).copyFile(fixture('one.pdf'), name);
  await page.goto('/pdf/to-html');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(name);
  await run(page, 'PDF to HTML');
  expect((await outputs(page))[0].bytes.toString('utf8')).toContain('<title>&#60;b&#62;bold &#38; &#34;quotes&#34;</title>');
});

test('Extract Images saves JPEGs byte for byte, other images as PNG with transparency, each once', async ({ page }) => {
  await open(page, 'extract-images', ['images.pdf']);
  await run(page, 'Extract Images');
  const files = await outputs(page);
  expect(files.map(file => file.name)).toEqual(['images-page-1-image-1.jpg', 'images-page-1-image-2.png', 'images-page-1-image-3.png']);
  expect(files[0].bytes.equals(await readFile(fixture('embedded-photo.jpg')))).toBe(true);
  const alpha = await pixels(page, files[1].bytes, 'image/png', [[0, 0], [0.5, 0.5]]);
  expect([alpha.width, alpha.height]).toEqual([96, 64]);
  expect(alpha.at[0][3]).toBe(0);
  expect(alpha.at[1]).toEqual([30, 160, 60, 255]);
  const gray = await pixels(page, files[2].bytes, 'image/png');
  expect([gray.width, gray.height]).toEqual([120, 80]);
  await open(page, 'extract-images', ['scan.pdf']);
  await run(page, 'Extract Images');
  const [scan] = await outputs(page);
  expect(scan.bytes.equals(await readFile(fixture('scan.jpg')))).toBe(true);
  await noHorizontalOverflow(page);
});

test('Extract Images explains when a PDF has no images', async ({ page }) => {
  await open(page, 'extract-images', ['mixed.pdf']);
  await expect(await failure(page, 'Extract Images')).toContainText('no embedded images');
});

/** Drags a box on the redaction page from one point to another, both as fractions of the page. */
async function drawBox(page: Page, from: [number, number], to: [number, number], pageNumber = 1) {
  const stage = page.getByTestId('redaction-page');
  await expect(stage.getByRole('img', { name: `Page ${pageNumber}`, exact: true })).toBeVisible();
  const box = (await stage.boundingBox())!;
  await page.mouse.move(box.x + from[0] * box.width, box.y + from[1] * box.height);
  await page.mouse.down();
  await page.mouse.move(box.x + (from[0] + to[0]) / 2 * box.width, box.y + (from[1] + to[1]) / 2 * box.height);
  await page.mouse.move(box.x + to[0] * box.width, box.y + to[1] * box.height);
  await page.mouse.up();
}
/** The single JPEG drawn on each page of a redacted PDF. */
function pageImages(doc: PDFDocument) {
  return doc.getPages().map(p => {
    const xobjects = p.node.Resources()!.lookup(PDFName.of('XObject')) as import('pdf-lib').PDFDict;
    return Buffer.from((doc.context.lookup(xobjects.values()[0]) as PDFRawStream).contents);
  });
}

test('Redact blacks out drawn boxes for good and keeps every page size, at every resolution', async ({ page }) => {
  for (const dpi of ['72', '150', '300']) {
    await open(page, 'redact', ['mixed.pdf']);
    await expect(page.locator('.settings').getByLabel('Resolution (DPI)')).toHaveValue('150');
    await page.locator('.settings').getByLabel('Resolution (DPI)').selectOption(dpi);
    // Page 1 shows "Line two has café and naïve" about 8% from the top; cover that line only.
    await drawBox(page, [0.05, 0.075], [0.6, 0.1]);
    await page.getByRole('button', { name: 'Next page' }).click();
    await expect(page.getByText('Page 2 of 3')).toBeVisible();
    await drawBox(page, [0.02, 0.02], [0.2, 0.08], 2);
    await page.getByRole('checkbox', { name: 'Every page' }).nth(1).check();
    await expect(page.getByText('Box 2 on every page')).toBeVisible();
    await run(page, 'Redact PDF');
    const [file] = await outputs(page);
    expect(file.name).toBe('mixed-redacted.pdf');
    const doc = await PDFDocument.load(file.bytes);
    // Every page keeps its displayed size, whatever the resolution.
    expect(doc.getPages().map(p => p.getSize())).toEqual([{ width: 595.28, height: 841.89 }, { width: 841.89, height: 595.28 }, { width: 841.89, height: 595.28 }]);
    expect((await pdfText(file.bytes)).join('')).toBe('');
    expect(doc.getTitle()).toBeUndefined();
    const [first, second] = pageImages(doc);
    const one = await pixels(page, first, 'image/jpeg', [[0.3, 0.087], [0.3, 0.3], [0.1, 0.05], [0.5, 0.115]]);
    expect(one.width).toBe(Math.ceil(595.28 * Number(dpi) / 72));
    expect(one.at[0].slice(0, 3).every(c => c < 30)).toBe(true);
    expect(one.at[1].slice(0, 3).every(c => c > 225)).toBe(true);
    expect(one.at[2].slice(0, 3).every(c => c < 30)).toBe(true);
    const two = await pixels(page, second, 'image/jpeg', [[0.1, 0.05], [0.5, 0.5]]);
    expect(two.at[0].slice(0, 3).every(c => c < 30)).toBe(true);
    expect(two.at[1].slice(0, 3).every(c => c > 225)).toBe(true);
    await page.getByRole('button', { name: 'Process another' }).click();
  }
});

test('Redact: whole-page blackout, removing boxes and the no-box message', async ({ page }) => {
  await open(page, 'redact', ['one.pdf']);
  await expect(page.getByTestId('redaction-page').getByRole('img', { name: 'Page 1', exact: true })).toBeVisible();
  await expect(await failure(page, 'Redact PDF')).toContainText('Draw at least one box');
  await page.getByRole('button', { name: 'Clear files' }).click();
  await open(page, 'redact', ['one.pdf']);
  await drawBox(page, [0.1, 0.1], [0.3, 0.3]);
  await page.getByRole('button', { name: 'Remove box 1' }).click();
  await expect(page.locator('.pdf-redactor-box')).toHaveCount(0);
  await page.getByRole('button', { name: 'Black out this whole page' }).click();
  await run(page, 'Redact PDF');
  const doc = await PDFDocument.load((await outputs(page))[0].bytes);
  expect(doc.getPageCount()).toBe(2);
  const [first, second] = pageImages(doc);
  expect((await pixels(page, first, 'image/jpeg', [[0.5, 0.5], [0.01, 0.01], [0.99, 0.99]])).at.every(p => p.slice(0, 3).every(c => c < 30))).toBe(true);
  expect((await pixels(page, second, 'image/jpeg', [[0.5, 0.9]])).at[0].slice(0, 3).every(c => c > 225)).toBe(true);
});

test('Redact editor works on a phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'redact', ['mixed.pdf']);
  await drawBox(page, [0.1, 0.1], [0.5, 0.2]);
  await expect(page.locator('.pdf-redactor-box')).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Compare shows pages side by side, marks differences and word changes', async ({ page }) => {
  await open(page, 'compare', ['compare-a.pdf', 'compare-b.pdf']);
  const view = page.locator('.pdf-compare');
  await expect(view.getByText('Page 1 of 2')).toBeVisible();
  await expect(view.getByText('Page 1 of 3')).toBeVisible();
  await expect(view.getByRole('status').filter({ hasText: 'These pages differ' })).toBeVisible();
  await expect(view.getByRole('img', { name: 'A, page 1' })).toBeVisible();
  await view.getByRole('button', { name: 'Differences' }).click();
  const diff = view.getByRole('img', { name: /differences marked/ });
  await expect(diff).toBeVisible();
  // The changed word is marked in colour: red for the version only in A, blue for the one only in B.
  const marked = await diff.evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    const context = new OffscreenCanvas(img.naturalWidth, img.naturalHeight).getContext('2d', { willReadFrequently: true })!;
    context.drawImage(img, 0, 0);
    const { data: rgba } = context.getImageData(0, 0, img.naturalWidth, img.naturalHeight);
    let red = 0, blue = 0;
    for (let p = 0; p < rgba.length; p += 4) { if (rgba[p] === 220 && rgba[p + 1] === 38) red++; if (rgba[p] === 37 && rgba[p + 2] === 235) blue++; }
    return { red, blue };
  });
  expect(marked.red).toBeGreaterThan(100);
  expect(marked.blue).toBeGreaterThan(100);
  await view.getByRole('button', { name: 'Text changes' }).click();
  await expect(view.locator('.pdf-compare-text p').first()).toHaveText('The budget was approved rejected on Monday');
  await expect(view.locator('del')).toHaveText('approved ');
  await expect(view.locator('ins')).toHaveText('rejected ');
  await view.getByRole('button', { name: 'Next page of A' }).click();
  await view.getByRole('button', { name: 'Next page of B' }).click();
  await expect(view.getByText('Page 2 of 2')).toBeVisible();
  await expect(view.getByRole('status').filter({ hasText: 'No visible differences' })).toBeVisible();
  await expect(view.getByText('The text on these pages is the same.')).toBeVisible();
  await expect(view.getByRole('button', { name: 'Next page of A' })).toBeDisabled();
  await view.getByRole('button', { name: 'Next page of B' }).click();
  await view.getByRole('button', { name: 'Side by side' }).click();
  await expect(view.getByRole('img', { name: 'B, page 3' })).toBeVisible();
  await noHorizontalOverflow(page);
});

test('Compare downloads a report that marks every page', async ({ page }) => {
  await open(page, 'compare', ['compare-a.pdf', 'compare-b.pdf']);
  // The page view and the report measure the same pages the same way.
  const onScreen = (await page.locator('.pdf-compare').getByRole('status').filter({ hasText: 'These pages differ' }).innerText()).match(/differ: (.+ of the page changed)/)![1];
  await run(page, 'Compare PDF');
  const [file] = await outputs(page);
  expect(file.name).toBe('compare-a-comparison.pdf');
  const text = await pdfText(file.bytes);
  expect(text).toHaveLength(4);
  expect(text[0]).toContain('2 of 3 pages differ');
  expect(text[0]).toContain(`Page 1: Differences found (${onScreen})`);
  expect(text[0]).toContain('Page 2: No visible differences');
  expect(text[0]).toContain('Page 3: Only in compare-b.pdf');
  expect(text[3]).toContain('Page 3: Only in compare-b.pdf');
  await page.getByRole('button', { name: 'Process another' }).click();
  await open(page, 'compare', ['two.pdf', 'two.pdf']);
  await expect(page.locator('.pdf-compare').getByRole('status').filter({ hasText: 'No visible differences' })).toBeVisible();
  await run(page, 'Compare PDF');
  expect((await pdfText((await outputs(page))[0].bytes))[0]).toContain('No visible differences.');
});

test('Compare gives the same share of changed pixels on the page and in the report', async ({ page }, testInfo) => {
  // One deleted line of body text: about 0.6% of the page, which earlier came out as 0.6% on the page and 0.7% in the report.
  const lines = ['TERMS', 'Either party may end this agreement with 15 days notice.', 'The Studio keeps the right to show the work in its portfolio.', 'The Client owns the final website and its content.', 'Signed for Northwind Studio: R. Menon', 'Signed for the Client: S. Iyer'];
  const files: string[] = [];
  for (const [name, text] of [['terms-v1.pdf', lines], ['terms-v2.pdf', lines.filter((_, i) => i !== 2)]] as const) {
    const pdf = await PDFDocument.create();
    const [regular, bold] = [await pdf.embedFont(StandardFonts.Helvetica), await pdf.embedFont(StandardFonts.HelveticaBold)];
    const sheet = pdf.addPage([595.28, 841.89]);
    text.forEach((line, i) => sheet.drawText(line, { x: 60, y: 770 - i * 28, size: i === 0 ? 18 : 12, font: i === 0 ? bold : regular }));
    files.push(testInfo.outputPath(name));
    await writeFile(files.at(-1)!, await pdf.save());
  }
  await page.goto('/pdf/compare');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(files);
  await expect(page.locator('.pdf-compare').getByRole('status')).toHaveText('These pages differ: 0.6% of the page changed.');
  await run(page, 'Compare PDF');
  expect((await pdfText((await outputs(page))[0].bytes))[0]).toContain('Page 1: Differences found (0.6% of the page changed)');
});

test('Compare asks for a second PDF and notes when more than two are chosen', async ({ page }) => {
  await open(page, 'compare', ['one.pdf']);
  await expect(page.getByText('Add a second PDF to compare the two.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear files' }).click();
  await open(page, 'compare', ['one.pdf', 'two.pdf', 'mixed.pdf']);
  await expect(page.getByText('Only the first two PDFs are compared.')).toBeVisible();
});

test('OCR and the PDF reading tools work offline once the PDF and OCR packs are cached', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; const pack = await (await fetch('/offline-pack.json')).json(); const cache = await caches.open(pack.cacheName); await cache.addAll([...pack.groups.pdf.assets, ...pack.groups.ocr.assets]); });
  await page.reload();
  await context.setOffline(true);
  try {
    await open(page, 'ocr', ['ocr-scan.pdf']);
    await run(page, 'OCR PDF');
    expect((await pdfText((await outputs(page))[0].bytes))[0]).toMatch(/125\d/);
    await open(page, 'extract-images', ['images.pdf']);
    await run(page, 'Extract Images');
    expect(await outputs(page)).toHaveLength(3);
    await open(page, 'compare', ['compare-a.pdf', 'compare-b.pdf']);
    await expect(page.locator('.pdf-compare').getByRole('status').filter({ hasText: 'These pages differ' })).toBeVisible();
  } finally { await context.setOffline(false); }
});

test('the OCR and PDF packs hold only the files the tools use', async ({ page }) => {
  await page.goto('/');
  const pack = await page.evaluate(async () => (await fetch('/offline-pack.json')).json());
  expect(pack.groups.ocr.assets.sort()).toEqual(['eng.traineddata.gz', 'fra.traineddata.gz', 'spa.traineddata.gz', 'tesseract-core-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'worker.min.js'].map(name => '/engines/tesseract/' + name));
  // Blog articles about PDFs are pages of the site, not part of the PDF tools.
  expect(pack.groups.pdf.assets.filter((asset: string) => asset.startsWith('/assets/'))).toEqual([expect.stringMatching(/^\/assets\/pdf\.worker-[\w-]+\.js$/)]);
  // Cores that an older Tesseract shipped are not served at all.
  for (const stale of ['tesseract-core.wasm.js', 'tesseract-core-simd.wasm.js']) expect((await page.request.get('/engines/tesseract/' + stale)).status()).toBe(404);
});

test('a tool opened but never run explains that it is not saved for offline use', async ({ page, context }) => {
  for (const [path, file, button] of [['/pdf/pdf-to-jpg', 'one.pdf', 'PDF to JPG'], ['/image/resize', 'embedded-photo.jpg', 'Resize Image']]) {
    await page.goto(path);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect(page.locator('.engine-status')).toHaveText('Online - engine not cached');
    await context.setOffline(true);
    try {
      await expect(page.locator('.engine-status')).toHaveText('Offline - not saved on this device');
      await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture(file));
      await page.getByRole('button', { name: button, exact: true }).click();
      await expect(page.getByRole('alert')).toContainText('This tool is not saved on this device yet, so it cannot run offline.');
      await expect(page.getByRole('alert')).toContainText('Offline ready');
      await expect(page.getByRole('alert')).not.toContainText('too large');
    } finally { await context.setOffline(false); }
  }
});

test('after one online run the status says how much of the tool works offline', async ({ page, context }) => {
  for (const [path, file, button, status] of [['/pdf/pdf-to-jpg', 'one.pdf', 'PDF to JPG', 'Offline - ready for most files'], ['/image/resize', 'embedded-photo.jpg', 'Resize Image', 'Offline - ready']]) {
    await page.goto(path);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture(file));
    await run(page, button);
    await context.setOffline(true);
    try {
      await page.reload();
      await expect(page.locator('.engine-status')).toHaveText(status);
      await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture(file));
      await run(page, button);
    } finally { await context.setOffline(false); }
  }
});
