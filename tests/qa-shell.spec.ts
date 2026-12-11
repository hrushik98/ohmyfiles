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

test.describe('download sizes come from the build manifest', () => {
  // Without the service worker every request for the manifest can be held back by the test.
  test.use({ serviceWorkers: 'block' });
  const megabytes = (bytes: number) => `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  type Manifest = { cacheName: string; groups: Record<string, { assets: string[]; bytes: number; sizes?: Record<string, number> }> };
  const manifest = async (request: import('@playwright/test').APIRequestContext) => (await (await request.get('/offline-pack.json')).json()) as Manifest;
  /** Holds every answer for the manifest until the returned function is called. */
  async function holdManifest(page: import('@playwright/test').Page) {
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/offline-pack.json', async route => { await held; await route.continue(); });
    return release;
  }

  test('the offline panel shows a loading state until the sizes are known, never 0 B', async ({ page, request }) => {
    const pack = await manifest(request);
    const release = await holdManifest(page);
    await page.goto('/');
    await page.getByRole('button', { name: /Offline/ }).first().click();
    const panel = page.getByRole('dialog');
    await expect(panel.locator('.pack-total')).toContainText('Full offline pack: checking size.');
    await expect(panel.locator('.pack-row small')).toHaveText(Array(8).fill('Checking size'));
    await expect(panel).not.toContainText('0 B');
    await expect(panel).not.toContainText('Not downloaded');
    release();
    const total = Object.values(pack.groups).reduce((sum, group) => sum + group.bytes, 0);
    await expect(panel.locator('.pack-total')).toContainText(`Full offline pack: ${megabytes(total)}.`);
    await expect(panel.locator('.pack-row', { hasText: 'Transcription Model' }).locator('small')).toHaveText(`${megabytes(pack.groups.transcription.bytes)} download`);
    await expect(panel.locator('.pack-row', { hasText: 'Background Removal Model' }).locator('small')).toHaveText(`${megabytes(pack.groups.background_removal.bytes)} download`);
  });

  test('the privacy page states the real size of each engine and model', async ({ page, request }) => {
    const pack = await manifest(request);
    const release = await holdManifest(page);
    await page.goto('/privacy');
    await expect(page.locator('.pack-size[data-group="transcription"]')).toHaveText('checking the size');
    release();
    for (const group of ['pdf', 'compatibility', 'transcription', 'background_removal', 'ocr']) await expect(page.locator(`.pack-size[data-group="${group}"]`)).toHaveText(megabytes(pack.groups[group].bytes));
    // The card used to be squeezed into the first of three grid columns.
    await page.setViewportSize({ width: 1280, height: 800 });
    expect((await page.locator('.privacy-inspector .tool-list > div').boundingBox())!.width).toBe(800);
    // The page used to say 150 MB for transcription and 50 MB for background removal.
    await expect(page.locator('.privacy-inspector')).not.toContainText(/150 ?MB|approx/);
    await expect(page.locator('li', { hasText: 'Whisper tiny' })).toContainText(`(${megabytes(pack.groups.transcription.bytes)}) - A speech-to-text model, downloaded the first time you run Transcribe Audio.`);
  });

  test('a tool that needs a model says what its first run downloads, next to the button', async ({ page, request, context }) => {
    const pack = await manifest(request);
    const note = page.locator('.model-download-note');
    await page.goto('/image/remove-background');
    await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('photo.webp'));
    await expect(note).toHaveText(`One-time download: ${megabytes(pack.groups.background_removal.bytes)}Pressing Remove Background first downloads the background removal model, then keeps it on this device. Later runs need no download and work offline. Your file is never uploaded.`);
    expect(await note.evaluate(element => element.nextElementSibling?.textContent)).toContain('Remove Background');
    // Offline, the same note says why the tool cannot start yet.
    await context.setOffline(true);
    await expect(note).toHaveText(`Needs a ${megabytes(pack.groups.background_removal.bytes)} download firstYou are offline, and the background removal model is not on this device yet. Go online once to download it.`);
    await context.setOffline(false);

    // OCR loads the worker, one engine build and the chosen language, not the whole pack.
    const ocr = pack.groups.ocr.sizes!;
    const file = (end: string) => Object.keys(ocr).find(asset => asset.endsWith(end))!;
    const core = Math.max(...Object.keys(ocr).filter(asset => asset.endsWith('-lstm.wasm.js')).map(asset => ocr[asset]));
    const first = (language: string) => megabytes(ocr[file('/worker.min.js')] + core + ocr[file(`/${language}.traineddata.gz`)]);
    await page.goto('/pdf/ocr');
    await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('scan.jpg'));
    await expect(note).toContainText(`One-time download: ${first('eng')}Pressing OCR PDF first downloads the text recognition engine with the data for the chosen language`);
    await page.locator('.settings').getByLabel('Language').selectOption('spa');
    await expect(note).toContainText(`One-time download: ${first('spa')}`);
    expect(first('spa')).not.toBe(first('eng'));
    // With the engine and English on the device, English needs nothing and French only its own language data.
    await page.evaluate(async ({ cacheName, assets }) => { await (await caches.open(cacheName)).addAll(assets); }, { cacheName: pack.cacheName, assets: [file('/worker.min.js'), file('-simd-lstm.wasm.js'), file('/eng.traineddata.gz')] });
    await page.locator('.settings').getByLabel('Language').selectOption('eng');
    await expect(note).toHaveText('Nothing to download: the text recognition engine with the data for the chosen language is already on this device.');
    await page.locator('.settings').getByLabel('Language').selectOption('fra');
    await expect(note).toContainText(`One-time download: ${megabytes(ocr[file('/fra.traineddata.gz')])}`);

    // A tool without a model has no such note.
    await page.goto('/pdf/merge');
    await page.getByLabel('Select files', { exact: true }).setInputFiles([fixture('one.pdf'), fixture('two.pdf')]);
    await expect(page.getByRole('button', { name: 'Merge PDF', exact: true })).toBeVisible();
    await expect(note).toHaveCount(0);
  });

  test('tool FAQs describe the model download the way the page behaves', async ({ page }) => {
    for (const [route, button] of [['/audio/transcribe', 'Transcribe Audio'], ['/image/remove-background', 'Remove Background']]) {
      await page.goto(route);
      const answer = page.locator('details', { hasText: 'Is the model downloaded?' });
      await expect(answer, route).toContainText(`Yes, the first time you press ${button}. The page shows the size of the download next to the button before you start.`);
      await expect(page.locator('main'), route).not.toContainText('explicitly');
    }
  });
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
