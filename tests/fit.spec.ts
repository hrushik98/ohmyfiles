import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const fixture = (name: string) => path.resolve('tests/fixtures', name);
async function download(page: Page) {
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download', exact: true }).first().click();
  return readFile((await (await event).path())!);
}
async function run(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible({ timeout: 120_000 });
}
async function pdfText(bytes: Buffer) {
  const task = getDocument({ data: new Uint8Array(bytes), useSystemFonts: true });
  const doc = await task.promise;
  let text = '';
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    text += content.items.map(item => ('str' in item ? item.str : '')).join(' ') + '\n';
  }
  await task.destroy();
  return text;
}

test('compress a scanned PDF under 200 KB and keep its text', async ({ page }) => {
  await page.goto('/pdf/compress-to-size');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('scan.pdf'));
  await page.getByRole('button', { name: '200 KB', exact: true }).click();
  await expect(page.getByLabel('Target size (KB)')).toHaveValue('200');
  await run(page, 'Compress PDF to Size');
  await expect(page.getByText(/Images recompressed, text kept/)).toBeVisible();
  const bytes = await download(page);
  expect(bytes.length).toBeLessThanOrEqual(200 * 1024);
  expect(bytes.length).toBeGreaterThan(20 * 1024);
  const doc = await PDFDocument.load(bytes);
  expect(doc.getPageCount()).toBe(2);
  const text = await pdfText(bytes);
  expect(text).toContain('SELECTABLE SCAN TEXT 1');
  expect(text).toContain('SELECTABLE SCAN TEXT 2');
});

test('compress to size explains when the target is out of reach, then rasterizes when allowed', async ({ page }) => {
  await page.goto('/pdf/compress-to-size');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('scan-lossless.pdf'));
  await page.getByLabel('Target size (KB)').fill('150');
  await page.getByLabel(/turn pages into images/).uncheck();
  await page.getByRole('button', { name: 'Compress PDF to Size', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('The smallest we could make this PDF is', { timeout: 60_000 });
  await expect(page.getByRole('alert')).toContainText('Allow converting pages to images');

  await page.getByLabel(/turn pages into images/).check();
  await run(page, 'Compress PDF to Size');
  await expect(page.getByText(/Pages converted to images/)).toBeVisible();
  const bytes = await download(page);
  expect(bytes.length).toBeLessThanOrEqual(150 * 1024);
  expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
});

test('a PDF already under the target is returned unchanged in size', async ({ page }) => {
  await page.goto('/pdf/compress-to-size');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('one.pdf'));
  await run(page, 'Compress PDF to Size');
  await expect(page.getByText('Already under 200 KB, returned unchanged')).toBeVisible();
  const bytes = await download(page);
  expect(bytes.length).toBeLessThanOrEqual(200 * 1024);
});

test('images to PDF respects a size limit', async ({ page }) => {
  await page.goto('/pdf/image-to-pdf');
  await page.getByLabel('Select files', { exact: true }).setInputFiles([fixture('scan.jpg'), fixture('私密-image.png')]);
  await page.getByLabel('Size limit').selectOption('200');
  await run(page, 'Image to PDF');
  const bytes = await download(page);
  expect(bytes.length).toBeLessThanOrEqual(200 * 1024);
  expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
});
