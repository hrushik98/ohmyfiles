import { test, expect } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const fixture = (name: string) => path.resolve('tests/fixtures', name);

test.beforeEach(async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', error => problems.push(String(error)));
  page.on('console', message => { if (message.type() === 'error') problems.push(message.text()); });
  (page as unknown as { problems: string[] }).problems = problems;
});
test.afterEach(async ({ page }) => {
  expect((page as unknown as { problems: string[] }).problems).toEqual([]);
});

async function searchNames(page: import('@playwright/test').Page, query: string) {
  await page.getByRole('textbox', { name: 'Search tools' }).fill(query);
  return page.locator('.tool-link h3').allTextContents();
}

test('search understands the phrases people actually type', async ({ page }) => {
  await page.goto('/');
  // First result for each phrase.
  for (const [query, first] of [
    ['png to jpg', 'Image Converter'],
    ['jpg to pdf', 'Image to PDF'],
    ['pdf to jpg', 'PDF to JPG'],
    ['remove bg', 'Remove Background'],
    ['resize photo', 'Resize Image'],
    ['make pdf smaller', 'Compress PDF'],
    ['video to mp3', 'Extract Audio From Video'],
    ['unzip', 'Inspect Archive'],
    ['word', 'Extract Word Text'],
    ['combine', 'Merge PDF'],
    ['subtitle', 'Transcribe Audio'],
    ['pdf password remove', 'Unlock PDF'],
  ]) expect((await searchNames(page, query))[0], query).toBe(first);
  // "word" must not match "password".
  expect(await searchNames(page, 'word')).not.toContain('Protect PDF');
  expect(await searchNames(page, 'excel')).toEqual(expect.arrayContaining(['Sheet to CSV', 'CSV to Workbook', 'Inspect Workbook']));
  expect(await searchNames(page, 'PDF')).toHaveLength(28);
  expect(await searchNames(page, 'xyzzy')).toEqual([]);
  await expect(page.locator('.empty-results')).toBeVisible();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(page.locator('.tool-link')).toHaveCount(92);
});

test('rename template names the download and keeps the real extension', async ({ page }) => {
  await page.goto('/image/convert');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('私密-image.png'));
  await page.getByLabel('Output format').selectOption('jpg');
  await page.getByText('Rename output files').click();
  await page.getByLabel('Name template').fill('{name}-web-{date}{ext}');
  await page.getByRole('button', { name: 'Image Converter', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible();
  const today = new Date().toISOString().slice(0, 10);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download', exact: true }).first().click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(`私密-image-web-${today}.jpg`);
  expect((await readFile((await file.path())!)).subarray(0, 3)).toEqual(Buffer.from([255, 216, 255]));
});

test('rename template without an extension still gets one, and several outputs stay distinct', async ({ page }) => {
  await page.goto('/pdf/pdf-to-jpg');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('two.pdf'));
  await page.getByText('Rename output files').click();
  await page.getByLabel('Name template').fill('scan: page');
  await page.getByRole('button', { name: 'PDF to JPG', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible();
  const names = await page.locator('.output-file strong').allTextContents();
  expect(names).toEqual(['scan- page-1.jpg', 'scan- page-2.jpg', 'scan- page-3.jpg']);
});

test('an empty rename template leaves the default name alone', async ({ page }) => {
  await page.goto('/pdf/merge');
  await page.getByLabel('Select files', { exact: true }).setInputFiles([fixture('one.pdf'), fixture('two.pdf')]);
  await page.getByRole('button', { name: 'Merge PDF', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download', exact: true }).first().click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('one-merged.pdf');
  expect((await PDFDocument.load(await readFile((await file.path())!))).getPageCount()).toBe(5);
});

test('the offline question appears once on every tool page', async ({ page }) => {
  for (const route of ['/pdf/merge', '/pdf/headers-footers', '/video/merge', '/image/collage']) {
    await page.goto(route);
    await expect(page.locator('summary', { hasText: 'Can I use this offline?' }), route).toHaveCount(1);
  }
  await expect(page.getByRole('heading', { name: 'About Image Collage' })).toBeVisible();
});

test('unknown pages answer 404 and say so, known pages answer 200', async ({ page, request }) => {
  for (const route of ['/nope/nothing', '/pdf/zzz', '/history']) {
    const response = await request.get(route);
    expect(response.status(), route).toBe(404);
    expect(await response.text()).toContain('noindex');
  }
  for (const route of ['/', '/pdf', '/pdf/merge', '/privacy', '/models', '/guide', '/feedback', '/image/ibps-photo']) expect((await request.get(route)).status(), route).toBe(200);
  expect(await (await request.get('/sitemap.xml')).text()).toContain('https://ohmyfiles.com/privacy<');
  (page as unknown as { problems: string[] }).problems.length = 0;
  page.on('console', () => { (page as unknown as { problems: string[] }).problems.length = 0; });
  await page.goto('/nope/nothing');
  await expect(page.getByRole('heading', { name: 'Page not found.' })).toBeVisible();
  await expect(page).toHaveTitle('Page not found | OhMyFiles');
  await page.getByRole('link', { name: 'Browse all tools' }).click();
  await expect(page.getByRole('heading', { name: 'Good things. Smaller files. All yours.' })).toBeVisible();
});

test('each standalone page has its own title', async ({ page }) => {
  for (const [route, title] of [['/privacy', 'Privacy Inspector | OhMyFiles'], ['/models', 'Model Manager | OhMyFiles'], ['/guide', 'User Guide | OhMyFiles'], ['/feedback', 'Feedback | OhMyFiles']]) {
    await page.goto(route);
    await expect(page).toHaveTitle(title);
  }
});

test('Escape closes the offline panel', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Offline/ }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('local history is off by default, records jobs by tool name once enabled, and clears', async ({ page }) => {
  page.on('dialog', dialog => void dialog.accept());
  await page.goto('/pdf');
  await expect(page.getByLabel('Keep local history of my jobs')).not.toBeChecked();
  await page.getByLabel('Keep local history of my jobs').check();
  await page.goto('/pdf/merge');
  await page.getByLabel('Select files', { exact: true }).setInputFiles([fixture('one.pdf'), fixture('two.pdf')]);
  await page.getByRole('button', { name: 'Merge PDF', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible();
  await page.goto('/pdf');
  await page.getByRole('button', { name: 'View History' }).click();
  const history = page.locator('.history-settings');
  await expect(history).toContainText('Merge PDF');
  await expect(history).toContainText('one.pdf, two.pdf');
  await expect(history).toContainText('completed');
  await history.getByRole('button', { name: 'Clear All' }).click();
  await expect(history).toContainText('No history found.');
});

const presets: [slug: string, width: number, height: number, minKb: number, maxKb: number][] = [
  ['image/photo-under-20kb', 0, 0, 0, 20], ['image/photo-under-50kb', 0, 0, 0, 50], ['image/photo-under-100kb', 0, 0, 0, 100], ['image/photo-under-200kb', 0, 0, 0, 200],
  ['image/ibps-photo', 200, 230, 20, 50], ['image/ibps-signature', 140, 60, 10, 20], ['image/ibps-thumb-impression', 240, 240, 20, 50], ['image/ibps-declaration', 800, 400, 50, 100],
  ['image/ssc-photo', 350, 450, 20, 50], ['image/ssc-signature', 300, 100, 10, 20],
];
test('every photo preset page produces a JPG inside its pixel and KB limits', async ({ page }) => {
  for (const [slug, width, height, minKb, maxKb] of presets) {
    await page.goto('/' + slug);
    await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('scan.jpg'));
    await page.locator('button.process-button').click();
    await expect(page.getByRole('heading', { name: 'All done. All yours.' }), slug).toBeVisible({ timeout: 60000 });
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download', exact: true }).first().click();
    const bytes = await readFile((await (await download).path())!);
    expect(bytes.subarray(0, 3), slug).toEqual(Buffer.from([255, 216, 255]));
    expect(bytes.length, slug).toBeLessThanOrEqual(maxKb * 1024);
    expect(bytes.length, slug).toBeGreaterThanOrEqual(minKb * 1024);
    const shown = await page.locator('.result-preview').first().evaluate((el: HTMLImageElement) => ({ width: el.naturalWidth, height: el.naturalHeight }));
    if (width) expect(shown, slug).toEqual({ width, height });
    else expect(shown.width / shown.height, slug).toBeCloseTo(1240 / 1754, 1);
  }
});

test('every PDF size preset page lands under its limit and stays a readable PDF', async ({ page }) => {
  (page as unknown as { problems: string[] }).problems.length = 0;
  for (const [slug, kb] of [['compress-to-100kb', 100], ['compress-to-200kb', 200], ['compress-to-300kb', 300], ['compress-to-500kb', 500], ['compress-to-1mb', 1024], ['compress-to-2mb', 2048]] as const) {
    await page.goto('/pdf/' + slug);
    await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('scan.pdf'));
    await expect(page.getByLabel('Target size (KB)')).toHaveValue(String(kb));
    await page.locator('button.process-button').click();
    await expect(page.getByRole('heading', { name: 'All done. All yours.' }), slug).toBeVisible({ timeout: 60000 });
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download', exact: true }).first().click();
    const bytes = await readFile((await (await download).path())!);
    expect(bytes.length, slug).toBeLessThanOrEqual(kb * 1024);
    expect((await PDFDocument.load(bytes)).getPageCount(), slug).toBe(2);
  }
});

test('files can be added and removed one at a time before merging', async ({ page }) => {
  (page as unknown as { problems: string[] }).problems.length = 0;
  await page.goto('/pdf/merge');
  const picker = page.getByLabel('Select files', { exact: true });
  await picker.setInputFiles(fixture('one.pdf'));
  await page.getByRole('button', { name: 'Add more files' }).click();
  await picker.setInputFiles([fixture('two.pdf'), fixture('scan.pdf')]);
  await expect(page.locator('.selected-file strong')).toHaveText(['one.pdf', 'two.pdf', 'scan.pdf']);
  await page.getByRole('button', { name: 'Remove scan.pdf' }).click();
  await expect(page.locator('.selected-file strong')).toHaveText(['one.pdf', 'two.pdf']);
  await page.getByRole('button', { name: 'Replace selection' }).click();
  await picker.setInputFiles([fixture('two.pdf'), fixture('one.pdf')]);
  await expect(page.locator('.selected-file strong')).toHaveText(['two.pdf', 'one.pdf']);
  await page.getByRole('button', { name: 'Merge PDF', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download', exact: true }).first().click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('two-merged.pdf');
  expect((await PDFDocument.load(await readFile((await file.path())!))).getPageCount()).toBe(5);
});

test('results of a different kind show format and file count, never savings or a negative reduction', async ({ page }) => {
  (page as unknown as { problems: string[] }).problems.length = 0;
  await page.goto('/pdf/pdf-to-jpg');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('two.pdf'));
  await page.getByRole('button', { name: 'PDF to JPG', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible();
  const stats = page.locator('.result-stats');
  await expect(stats).toContainText('FormatJPG');
  await expect(stats).toContainText('Files3');
  await expect(stats).not.toContainText('Reduction');
  await expect(stats).not.toContainText('Saved');
  await expect(stats).not.toContainText('-');
  const [all, zip] = [await page.getByRole('button', { name: 'Download All' }).boundingBox(), await page.getByRole('button', { name: 'Download ZIP' }).boundingBox()];
  expect(zip!.x - (all!.x + all!.width)).toBeGreaterThanOrEqual(8);
});

test('Download ZIP keeps the file names shown in the result list', async ({ page }) => {
  const { unzipSync } = await import('fflate');
  (page as unknown as { problems: string[] }).problems.length = 0;
  await page.goto('/pdf/pdf-to-jpg');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('two.pdf'));
  await page.getByRole('button', { name: 'PDF to JPG', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible();
  const shown = await page.locator('.output-file strong').allTextContents();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download ZIP' }).click();
  const entries = unzipSync(new Uint8Array(await readFile((await (await download).path())!)));
  expect(Object.keys(entries)).toEqual(shown);
  expect(shown).toHaveLength(3);
  for (const bytes of Object.values(entries)) expect(Buffer.from(bytes.subarray(0, 3))).toEqual(Buffer.from([255, 216, 255]));
});

test('a tool that needs a model pack is offline-ready only when that pack is cached too', async ({ page }) => {
  (page as unknown as { problems: string[] }).problems.length = 0;
  const cache = (groups: string[]) => page.evaluate(async names => {
    await navigator.serviceWorker.ready;
    const pack = await (await fetch('/offline-pack.json')).json();
    const store = await caches.open(pack.cacheName);
    for (const name of names) await store.addAll(pack.groups[name].assets);
  }, groups);
  await page.goto('/pdf/ocr');
  await cache(['core', 'pdf']);
  await page.reload();
  await expect(page.locator('.engine-status')).toHaveText('Online - engine not cached');
  await page.goto('/pdf/merge');
  await expect(page.locator('.engine-status')).toHaveText('Online - engine cached');
  await cache(['ocr']);
  await page.goto('/pdf/ocr');
  await expect(page.locator('.engine-status')).toHaveText('Online - engine cached');
});

test('text results can be read on the page without downloading', async ({ page }) => {
  (page as unknown as { problems: string[] }).problems.length = 0;
  await page.goto('/document/extract-text');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('sample.docx'));
  await page.getByRole('button', { name: 'Extract Word Text', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible();
  const preview = page.locator('.text-preview');
  await expect(preview).toHaveCount(1);
  await expect(preview.locator('pre')).toContainText('Private Fixture Title');
  await expect(preview.locator('pre')).toContainText('Hello world');
  // Binary results get no text preview.
  await page.goto('/pdf/merge');
  await page.getByLabel('Select files', { exact: true }).setInputFiles([fixture('one.pdf'), fixture('two.pdf')]);
  await page.getByRole('button', { name: 'Merge PDF', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible();
  await expect(page.locator('.text-preview')).toHaveCount(0);
  // Same kind of file and smaller: savings are shown.
  await expect(page.locator('.result-stats')).toContainText('Saved');
  await expect(page.locator('.result-stats')).toContainText('Reduction');
});
