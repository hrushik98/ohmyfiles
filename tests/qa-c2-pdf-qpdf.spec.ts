// End-to-end checks for the qpdf-based PDF tools: protect, unlock, Aadhaar unlock, compress, metadata, organize, page numbers, watermark and repair.
// Every test drives the real UI, downloads the result and reopens it with qpdf 12 (the build the app ships), pdf-lib or PDF.js.
import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { qpdf } from './qpdf-node.mjs';

const BASE = process.env.BASE_URL || 'http://localhost:4173';
const fixture = (name: string) => path.resolve('tests/fixtures', name);

// No request may leave the origin, upload anything or carry a query string.
test.beforeEach(async ({ context }) => {
  await context.route('**/*', async route => {
    const r = route.request();
    const url = new URL(r.url());
    if (url.protocol === 'http:' || url.protocol === 'https:') { expect(url.origin).toBe(BASE); expect(r.method()).toBe('GET'); expect(r.postData()).toBeNull(); expect(url.search).toBe(''); }
    await route.continue();
  });
});

/** Collects console errors and warnings and page errors. */
function watchConsole(page: Page) {
  const problems: string[] = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', e => problems.push(`pageerror: ${e.message}`));
  return problems;
}
async function open(page: Page, slug: string, files: string | string[] | { name: string; mimeType: string; buffer: Buffer }) {
  await page.goto('/pdf/' + slug);
  await page.getByLabel('Select files', { exact: true }).setInputFiles(typeof files === 'string' ? fixture(files) : Array.isArray(files) ? files.map(fixture) : files);
}
async function run(page: Page, button: string) {
  await page.getByRole('button', { name: button, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible({ timeout: 90_000 });
}
/** Runs and expects an error. The heading above the message names the kind of problem: only real file problems blame the file. */
async function failsWith(page: Page, button: string, message: string, heading = 'We couldn’t process this file.') {
  await page.getByRole('button', { name: button, exact: true }).click();
  await expect(page.getByRole('alert')).toContainText(message, { timeout: 60_000 });
  await expect(page.getByRole('alert').locator('strong')).toHaveText(heading);
  await expect(page.getByRole('alert')).not.toContainText(/[A-Z_]{6,}:/);
  await expect(page.getByRole('button', { name: button, exact: true })).toBeEnabled();
}
async function download(page: Page) {
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download', exact: true }).first().click();
  const file = await event;
  return { name: file.suggestedFilename(), bytes: await readFile((await file.path())!) };
}
const engineNote = (page: Page) => page.locator('.results p.small').first();
const check = async (bytes: Uint8Array, password?: string) => (await qpdf([...(password ? ['--password=' + password] : []), '--check', 'x.pdf'], { 'x.pdf': bytes })).code;
const requiresPassword = async (bytes: Uint8Array, password = '') => (await qpdf([...(password ? ['--password=' + password] : []), '--requires-password', 'x.pdf'], { 'x.pdf': bytes })).code;

/** Fill opacity (/ca) of the graphics states each page uses. */
async function fillOpacities(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map(page => {
    const states = page.node.Resources()?.lookupMaybe(PDFName.of('ExtGState'), PDFDict);
    return states?.values().map(ref => doc.context.lookup(ref, PDFDict).lookupMaybe(PDFName.of('ca'), PDFNumber)?.asNumber()).find(n => n !== undefined);
  });
}

/** Text of every page, and where each run of text sits on screen: x, y from the top-left of the visible page, its size and its angle (counterclockwise). */
async function layout(bytes: Uint8Array, password?: string) {
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), password, verbosity: 0 });
  const doc = await task.promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const view = page.getViewport({ scale: 1 });
    const items = (await page.getTextContent()).items.filter((item): item is typeof item & { str: string; transform: number[]; width: number } => 'str' in item && !!item.str.trim()).map(item => {
      const [a, b, , , x, y] = pdfjs.Util.transform(view.transform, item.transform);
      return { text: item.str, x, y, size: Math.hypot(a, b), angle: Math.round(Math.atan2(-b, a) * 180 / Math.PI) + 0, width: item.width };
    });
    pages.push({ width: view.width, height: view.height, items, text: items.map(i => i.text).join(' ') });
  }
  await task.destroy();
  return pages;
}

test('Protect PDF encrypts with AES-256 and the exact password, and refuses bad input clearly', async ({ page }) => {
  const problems = watchConsole(page);
  await open(page, 'protect', { name: 'résumé 私密.pdf', mimeType: 'application/pdf', buffer: await readFile(fixture('two.pdf')) });
  await failsWith(page, 'Protect PDF', 'Enter a password to protect the PDF with.', 'Check the settings.');
  await page.getByLabel('Password', { exact: true }).fill('pässwörd 私');
  await page.getByLabel('Confirm password').fill('pässwörd');
  await expect(page.getByText('The passwords do not match yet.')).toBeVisible();
  await failsWith(page, 'Protect PDF', 'The two passwords do not match.', 'Check the settings.');
  await page.getByLabel('Confirm password').fill('pässwörd 私');
  await run(page, 'Protect PDF');
  await expect(engineNote(page)).toContainText('AES-256 encryption');
  const { name, bytes } = await download(page);
  expect(name).toBe('résumé 私密-protected.pdf');
  const encryption = await qpdf(['--password=pässwörd 私', '--show-encryption', 'x.pdf'], { 'x.pdf': bytes });
  expect(encryption.stdout).toContain('R = 6');
  expect(encryption.stdout).toContain('file encryption method: AESv3');
  expect(await requiresPassword(bytes)).toBe(0);
  expect(await requiresPassword(bytes, 'wrong')).toBe(0);
  expect(await check(bytes, 'pässwörd 私')).toBe(0);
  expect((await layout(bytes, 'pässwörd 私')).map(p => p.text)).toEqual(['PRIVATE_FIXTURE_two_0', 'PRIVATE_FIXTURE_two_1', 'PRIVATE_FIXTURE_two_2']);

  await open(page, 'protect', 'protected.pdf');
  await page.getByLabel('Password', { exact: true }).fill('x');
  await page.getByLabel('Confirm password').fill('x');
  await failsWith(page, 'Protect PDF', 'This PDF already has a password. Unlock it first', 'This file is locked.');
  expect(problems).toEqual([]);
});

test('Unlock PDF removes AES and RC4 passwords and owner-only restrictions, and explains every failure', async ({ page }) => {
  const problems = watchConsole(page);
  for (const [file, password] of [['protected.pdf', 'open sesame'], ['protected-rc4.pdf', 'legacy'], ['restricted.pdf', '']]) {
    await open(page, 'unlock', file);
    if (password) await page.getByLabel('Password', { exact: true }).fill(password);
    await run(page, 'Unlock PDF');
    await expect(engineNote(page)).toContainText(password ? 'Password removed' : 'Restrictions removed');
    const { name, bytes } = await download(page);
    expect(name).toBe(file.replace('.pdf', '-unlocked.pdf'));
    expect(await requiresPassword(bytes)).toBe(2);
    expect(await check(bytes)).toBe(0);
    expect((await layout(bytes)).length).toBe(3);
  }
  await open(page, 'unlock', 'protected.pdf');
  await failsWith(page, 'Unlock PDF', 'This PDF needs its password to open.', 'This file is locked.');
  await page.getByLabel('Password', { exact: true }).fill('Open Sesame');
  await failsWith(page, 'Unlock PDF', 'That password did not open this PDF.', 'That password did not work.');
  await open(page, 'unlock', 'two.pdf');
  await failsWith(page, 'Unlock PDF', 'This PDF is not password protected, so there is nothing to unlock.', 'There is nothing to do in this file.');
  expect(problems).toEqual([]);
});

test('Unlock Aadhaar PDF builds the password from name and year, including names with initials', async ({ page }, info) => {
  const problems = watchConsole(page);
  await open(page, 'unlock-aadhaar', 'EAadhaar_2024.pdf');
  await page.getByLabel('Name as printed on your Aadhaar').fill('Suresh Kumar');
  await page.getByLabel('Year of birth').fill('1990');
  await run(page, 'Unlock Aadhaar PDF');
  const { name, bytes } = await download(page);
  expect(name).toBe('EAadhaar_2024-unlocked.pdf');
  expect(await requiresPassword(bytes)).toBe(2);
  expect((await layout(bytes)).map(p => p.text)).toEqual(['PRIVATE_FIXTURE_two_0', 'PRIVATE_FIXTURE_two_1', 'PRIVATE_FIXTURE_two_2']);

  // "K. RAMESH" keeps the full stop: the password is K.RA1985, which only the second candidate produces.
  const initials = info.outputPath('EAadhaar_initials.pdf');
  const encrypted = await qpdf(['--encrypt', 'K.RA1985', 'owner', '256', '--', 'i.pdf', 'o.pdf'], { 'i.pdf': await readFile(fixture('two.pdf')) }, ['o.pdf']);
  await (await import('node:fs/promises')).writeFile(initials, encrypted.files['o.pdf']);
  await page.goto('/pdf/unlock-aadhaar');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(initials);
  await page.getByLabel('Name as printed on your Aadhaar').fill('K. Ramesh');
  await page.getByLabel('Year of birth').fill('1890');
  await failsWith(page, 'Unlock Aadhaar PDF', 'Enter the year of birth as 4 digits between 1900', 'Check the settings.');
  await page.getByLabel('Year of birth').fill('1985');
  await run(page, 'Unlock Aadhaar PDF');
  expect(await requiresPassword((await download(page)).bytes)).toBe(2);

  await open(page, 'unlock-aadhaar', 'two.pdf');
  await page.getByLabel('Name as printed on your Aadhaar').fill('Suresh Kumar');
  await page.getByLabel('Year of birth').fill('1990');
  await failsWith(page, 'Unlock Aadhaar PDF', 'This PDF is not password protected', 'There is nothing to do in this file.');
  expect(problems).toEqual([]);
});

test('Compress PDF levels shrink losslessly, Strong recompresses images, and a bigger result is never returned', async ({ page }) => {
  test.setTimeout(240_000);
  const problems = watchConsole(page);
  const input = await readFile(fixture('uncompressed.pdf'));
  const sizes: Record<string, number> = {};
  for (const level of ['light', 'balanced', 'strong']) {
    await open(page, 'compress', 'uncompressed.pdf');
    await expect(page.getByLabel('Compression level')).toHaveValue('balanced');
    await page.getByLabel('Compression level').selectOption(level);
    await run(page, 'Compress PDF');
    const { name, bytes } = await download(page);
    expect(name).toBe('uncompressed-compressed.pdf');
    expect(await check(bytes)).toBe(0);
    const pages = await layout(bytes);
    expect(pages.length).toBe(20);
    expect(pages[19].text).toContain('Line 59 of page 20: the quick brown fox');
    sizes[level] = bytes.length;
  }
  expect(sizes.light).toBeLessThan(input.length * 0.15);
  expect(sizes.balanced).toBeLessThanOrEqual(sizes.light);

  // A lossless scan only shrinks when its image may become JPEG.
  await open(page, 'compress', 'scan-lossless.pdf');
  await page.getByLabel('Compression level').selectOption('strong');
  await run(page, 'Compress PDF');
  const strong = (await download(page)).bytes;
  expect(strong.length).toBeLessThan((await readFile(fixture('scan-lossless.pdf'))).length * 0.25);
  expect(Buffer.from(strong).toString('latin1')).toContain('/DCTDecode');
  expect(await check(strong)).toBe(0);

  // Already compact: the original comes back byte for byte.
  await open(page, 'compress', 'two.pdf');
  await run(page, 'Compress PDF');
  await expect(engineNote(page)).toContainText('Already compact, original kept');
  expect((await download(page)).bytes.equals(await readFile(fixture('two.pdf')))).toBe(true);

  // A 23 MB, 20-page document goes through and stays valid.
  await open(page, 'compress', 'large.pdf');
  await run(page, 'Compress PDF');
  const large = (await download(page)).bytes;
  expect(large.length).toBeLessThanOrEqual((await readFile(fixture('large.pdf'))).length);
  expect((await qpdf(['--show-npages', 'x.pdf'], { 'x.pdf': large })).stdout.trim()).toBe('20');

  // Camera photos already stored as JPEG: lossless levels keep the original, Strong scales them to 2400 pixels and re-encodes them.
  const report = await readFile(fixture('photo-report.pdf'));
  await open(page, 'compress', 'photo-report.pdf');
  await run(page, 'Compress PDF');
  await expect(engineNote(page)).toContainText('Already compact, original kept');
  await open(page, 'compress', 'photo-report.pdf');
  await page.getByLabel('Compression level').selectOption('strong');
  await expect(page.getByText('scales large ones down to 2400 pixels')).toBeVisible();
  await run(page, 'Compress PDF');
  await expect(engineNote(page)).toContainText('2 photos recompressed');
  const photos = await download(page);
  expect(photos.bytes.length).toBeLessThan(report.length * 0.2);
  expect(await check(photos.bytes)).toBe(0);
  expect((await layout(photos.bytes)).map(p => p.text)).toEqual(['PRIVATE_FIXTURE_photo_0', 'PRIVATE_FIXTURE_photo_1']);
  const shrunk = await PDFDocument.load(photos.bytes);
  const sizes2 = shrunk.getPages().map(p => { const xobjects = p.node.Resources()!.lookup(PDFName.of('XObject'), PDFDict); const image = xobjects.lookup(xobjects.keys()[0], PDFRawStream); return [image.dict.lookup(PDFName.of('Width'), PDFNumber).asNumber(), image.dict.lookup(PDFName.of('Height'), PDFNumber).asNumber()]; });
  expect(sizes2).toEqual([[2400, 1800], [2400, 1800]]);

  await open(page, 'compress', 'protected.pdf');
  await failsWith(page, 'Compress PDF', 'This PDF is password protected. Unlock it first with Unlock PDF.', 'This file is locked.');
  expect(problems).toEqual([]);
});

test('PDF metadata is shown in full and can be removed', async ({ page }) => {
  const problems = watchConsole(page);
  await open(page, 'metadata', 'metadata-rich.pdf');
  await expect(page.getByLabel('Action')).toHaveValue('view');
  await run(page, 'View PDF Metadata');
  const report = await download(page);
  expect(report.name).toBe('metadata-rich-metadata.txt');
  const text = report.bytes.toString('utf8');
  for (const line of ['Title: Rapport annuel - Café 私密', 'Author: Zoë Ångström', 'Subject: Fixture subject line', 'Keywords: alpha beta gamma', 'Creator: Fixture Writer 2.1', 'Producer: Fixture Producer 9', 'Created: 2024-03-05 10:20:30 UTC', 'Modified: 2024-03-05 10:20:30 UTC', 'Company: PRIVATE_FIXTURE_COMPANY', 'Pages: 3', 'First page size: 300 x 200 pt', 'Encryption: None', 'PRIVATE_FIXTURE_XMP_AUTHOR']) expect(text).toContain(line);

  // Restricted files are read through a decrypted copy, so their real values show.
  await open(page, 'metadata', 'restricted.pdf');
  await run(page, 'View PDF Metadata');
  const restricted = (await download(page)).bytes.toString('utf8');
  expect(restricted).toContain('Creator: pdf-lib');
  expect(restricted).toContain('Encryption: Opens without a password, with editing or copying restrictions');

  await open(page, 'metadata', 'metadata-rich.pdf');
  await page.getByLabel('Action').selectOption('remove');
  await expect(page.getByText('Only the last-modified date is kept.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'View PDF Metadata', exact: true })).toHaveCount(0);
  await run(page, 'Remove PDF Metadata');
  const cleaned = await download(page);
  expect(cleaned.name).toBe('metadata-rich-no-metadata.pdf');
  const doc = await PDFDocument.load(cleaned.bytes, { updateMetadata: false });
  expect([doc.getTitle(), doc.getAuthor(), doc.getSubject(), doc.getKeywords(), doc.getCreator(), doc.getProducer(), doc.getCreationDate()]).toEqual([undefined, undefined, undefined, undefined, undefined, undefined, undefined]);
  expect(doc.getPageCount()).toBe(3);
  expect(cleaned.bytes.toString('latin1')).not.toMatch(/PRIVATE_FIXTURE_COMPANY|PRIVATE_FIXTURE_XMP_AUTHOR|\/Metadata/);

  await open(page, 'metadata', 'protected.pdf');
  await failsWith(page, 'View PDF Metadata', 'This PDF is password protected. Unlock it first with Unlock PDF.', 'This file is locked.');
  expect(problems).toEqual([]);
});

/** Every byte of a PDF after decryption, with streams decompressed, for searching what is left in it. */
async function plainText(bytes: Uint8Array) {
  const result = await qpdf(['--decrypt', '--qdf', '--object-streams=disable', 'i.pdf', 'o.pdf'], { 'i.pdf': bytes }, ['o.pdf']);
  return Buffer.from(result.files['o.pdf']).toString('latin1');
}

test('PDF metadata reports comments, attachments and page XMP, and Remove clears them, also on restricted files', async ({ page }) => {
  const problems = watchConsole(page);
  await open(page, 'metadata', 'commented.pdf');
  await run(page, 'View PDF Metadata');
  const report = (await download(page)).bytes.toString('utf8');
  for (const line of ['Comments: 2 comments (listed below)', 'Attached files: salary-notes.csv, 31 bytes', 'Other XMP blocks: On page 1', 'Page 1, Text, by PRIVATE_FIXTURE_REVIEWER, 2024-11-02 04:00:00 UTC: PRIVATE_FIXTURE_COMMENT check the salary', 'Page 1, Highlight, by PRIVATE_FIXTURE_REVIEWER, 2024-11-03 10:00:00 UTC']) expect(report).toContain(line);

  for (const file of ['commented.pdf', 'commented-restricted.pdf']) {
    // Without the checkbox: who and when go, the comments and the attachment stay.
    await open(page, 'metadata', file);
    await page.getByLabel('Action').selectOption('remove');
    await expect(page.getByLabel('Also delete comments and attached files')).not.toBeChecked();
    await run(page, 'Remove PDF Metadata');
    await expect(engineNote(page)).toContainText('Removed document information, all XMP metadata, comment authors and dates · Kept 2 comments and 1 attached file');
    const kept = (await download(page)).bytes;
    const keptText = await plainText(kept);
    for (const gone of ['PRIVATE_FIXTURE_AUTHOR', 'PRIVATE_FIXTURE_REVIEWER', 'PRIVATE_FIXTURE_PAGE_XMP', 'PRIVATE_FIXTURE_DOC_XMP', 'D:20241102', 'D:20241103']) expect(keptText).not.toContain(gone);
    for (const stays of ['PRIVATE_FIXTURE_COMMENT', 'PRIVATE_FIXTURE_ATTACHMENT', '/Highlight', '/Link']) expect(keptText).toContain(stays);

    // With the checkbox: comments, their pop-ups and the attachment go; the link stays.
    await open(page, 'metadata', file);
    await page.getByLabel('Action').selectOption('remove');
    await page.getByLabel('Also delete comments and attached files').check();
    await run(page, 'Remove PDF Metadata');
    await expect(engineNote(page)).toContainText('Removed document information, all XMP metadata, 2 comments, 1 attached file');
    const cleaned = (await download(page)).bytes;
    const cleanText = await plainText(cleaned);
    for (const gone of ['PRIVATE_FIXTURE_COMMENT', 'PRIVATE_FIXTURE_REVIEWER', 'PRIVATE_FIXTURE_ATTACHMENT', '/Highlight', '/Popup', 'EmbeddedFiles']) expect(cleanText).not.toContain(gone);
    expect(cleanText).toContain('/Link');
    expect(await check(cleaned)).toBe(0);
    expect((await layout(cleaned)).map(p => p.text)).toEqual(['PRIVATE_FIXTURE_letter_body']);
    // A restricted original stays restricted.
    const encryption = (await qpdf(['--show-encryption', 'x.pdf'], { 'x.pdf': cleaned })).stdout;
    expect(encryption.includes('print high resolution: not allowed')).toBe(file === 'commented-restricted.pdf');
  }
  expect(problems).toEqual([]);
});

test('Organize PDF moves, turns, copies and removes pages with buttons, on desktop and phone', async ({ page }) => {
  const problems = watchConsole(page);
  await open(page, 'organize', 'two.pdf');
  await expect(page.getByText('3 of 3 pages')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Make it yours' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Move page 3 earlier' }).click();
  await page.getByRole('button', { name: 'Move page 3 earlier' }).click();
  await page.getByRole('button', { name: 'Turn page 3 clockwise' }).click();
  await page.getByRole('button', { name: 'Copy page 1' }).click();
  await page.getByRole('button', { name: 'Remove page 2' }).click();
  await expect(page.getByText('3 of 3 pages (with copies)')).toBeVisible();
  await run(page, 'Organize PDF');
  await expect(engineNote(page)).toContainText('3 pages');
  const { name, bytes } = await download(page);
  expect(name).toBe('two-organized.pdf');
  const doc = await PDFDocument.load(bytes);
  expect(doc.getPages().map(p => p.getRotation().angle)).toEqual([90, 0, 0]);
  expect((await layout(bytes)).map(p => p.text)).toEqual(['PRIVATE_FIXTURE_two_2', 'PRIVATE_FIXTURE_two_0', 'PRIVATE_FIXTURE_two_0']);
  expect(await check(bytes)).toBe(0);

  // With every page removed nothing can run, and Reset brings the original order back.
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'organize', 'one.pdf');
  await page.getByRole('button', { name: 'Remove page 1' }).click();
  await page.getByRole('button', { name: 'Remove page 2' }).click();
  await expect(page.getByText('Every page is removed.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Organize PDF', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page.getByText('2 of 2 pages')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await run(page, 'Organize PDF');
  expect((await layout((await download(page)).bytes)).map(p => p.text)).toEqual(['PRIVATE_FIXTURE_one_0', 'PRIVATE_FIXTURE_one_1']);

  await open(page, 'organize', 'protected.pdf');
  await expect(page.getByText('Page previews could not be made, so the pages cannot be arranged.')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Organize PDF', exact: true })).toBeDisabled();
  expect(problems).toEqual([]);
});

test('Page numbers land upright in every position on portrait, landscape, rotated, offset and tiny pages', async ({ page }) => {
  test.setTimeout(240_000);
  const problems = watchConsole(page);
  await open(page, 'page-numbers', 'geometry.pdf');
  await expect(page.getByLabel('Format')).toHaveValue('Page {n} of {total}');
  await run(page, 'Add Page Numbers');
  const first = await download(page);
  expect(first.name).toBe('geometry-numbered.pdf');
  expect((await layout(first.bytes)).map(p => p.items.find(i => i.text.startsWith('Page'))?.text)).toEqual(['Page 1 of 5', 'Page 2 of 5', 'Page 3 of 5', 'Page 4 of 5', 'Page 5 of 5']);

  for (const position of ['bottom-left', 'bottom-center', 'bottom-right', 'top-left', 'top-center', 'top-right']) {
    await open(page, 'page-numbers', 'geometry.pdf');
    await page.getByLabel('Position').selectOption(position);
    await page.getByLabel('Format').fill('{n}/{total}');
    await page.getByLabel('Font size').fill('20');
    await run(page, 'Add Page Numbers');
    const pages = await layout((await download(page)).bytes);
    pages.forEach((p, i) => {
      const number = p.items.find(item => item.text === `${i + 1}/5`)!;
      expect(number, `${position} page ${i + 1}`).toBeTruthy();
      expect(number.angle).toBe(0);
      expect(Math.round(number.size)).toBe(20);
      const centre = number.x + number.width / 2;
      const [vertical, horizontal] = position.split('-');
      // In the chosen half, inside the page, and on large pages within the outer 15%.
      const edge = p.height > 300 ? 0.15 : 0.5;
      if (vertical === 'bottom') { expect(number.y).toBeGreaterThan(p.height * (1 - edge)); expect(number.y).toBeLessThan(p.height); }
      else { expect(number.y).toBeLessThan(p.height * edge); expect(number.y - number.size).toBeGreaterThan(0); }
      if (horizontal === 'center') expect(Math.abs(centre - p.width / 2)).toBeLessThan(2);
      if (horizontal === 'left') { expect(number.x).toBeGreaterThan(0); expect(centre).toBeLessThan(p.width * 0.3); }
      if (horizontal === 'right') { expect(number.x + number.width).toBeLessThan(p.width); expect(centre).toBeGreaterThan(p.width * 0.7); }
    });
  }

  await open(page, 'page-numbers', 'two.pdf');
  await page.getByLabel('Format').fill('第 {n} 页');
  await failsWith(page, 'Add Page Numbers', 'can only use Latin letters', 'Check the settings.');
  await page.getByLabel('Format').fill('Page');
  await failsWith(page, 'Add Page Numbers', 'The format needs {n}', 'Check the settings.');
  await open(page, 'page-numbers', 'restricted.pdf');
  await failsWith(page, 'Add Page Numbers', 'Remove them with Unlock PDF first', 'This file is locked.');
  expect(problems).toEqual([]);
});

test('Watermark is centred, fitted and turned as chosen on every page shape', async ({ page }) => {
  test.setTimeout(240_000);
  const problems = watchConsole(page);
  for (const [direction, angle] of [['45', 45], ['0', 0], ['90', 90]] as const) {
    await open(page, 'watermark', 'geometry.pdf');
    await expect(page.getByLabel('Watermark text')).toHaveValue('CONFIDENTIAL');
    await expect(page.getByLabel('Opacity (%)')).toHaveValue('30');
    await page.getByLabel('Direction').selectOption(direction);
    await run(page, 'Watermark PDF');
    const { name, bytes } = await download(page);
    expect(name).toBe('geometry-watermarked.pdf');
    expect(await fillOpacities(bytes)).toEqual([0.3, 0.3, 0.3, 0.3, 0.3]);
    for (const p of await layout(bytes)) {
      const mark = p.items.find(i => i.text === 'CONFIDENTIAL')!;
      expect(mark).toBeTruthy();
      expect(mark.angle).toBe(angle);
      // Centre of the text box, from the baseline start along the text and half a cap height up.
      const radians = angle * Math.PI / 180;
      const cx = mark.x + Math.cos(radians) * mark.width / 2 - Math.sin(radians) * mark.size * 0.36;
      const cy = mark.y - Math.sin(radians) * mark.width / 2 - Math.cos(radians) * mark.size * 0.36;
      expect(Math.abs(cx - p.width / 2)).toBeLessThan(p.width * 0.03);
      expect(Math.abs(cy - p.height / 2)).toBeLessThan(p.height * 0.03);
      const spanX = Math.abs(Math.cos(radians)) * mark.width + Math.abs(Math.sin(radians)) * mark.size * 0.72;
      const spanY = Math.abs(Math.sin(radians)) * mark.width + Math.abs(Math.cos(radians)) * mark.size * 0.72;
      expect(spanX).toBeLessThanOrEqual(p.width * 0.81);
      expect(spanY).toBeLessThanOrEqual(p.height * 0.81);
    }
  }
  await open(page, 'watermark', 'two.pdf');
  await page.getByLabel('Watermark text').fill('');
  await failsWith(page, 'Watermark PDF', 'Enter the watermark text.', 'Check the settings.');
  await page.getByLabel('Watermark text').fill('Ünïcödé ✓');
  await failsWith(page, 'Watermark PDF', '"✓" is not one of them', 'Check the settings.');
  await open(page, 'watermark', 'restricted.pdf');
  await failsWith(page, 'Watermark PDF', 'Remove them with Unlock PDF first', 'This file is locked.');
  expect(problems).toEqual([]);
});

test('Repair PDF rebuilds broken cross-references and truncated files into valid PDFs', async ({ page }, info) => {
  const problems = watchConsole(page);
  await open(page, 'repair', 'damaged.pdf');
  await run(page, 'Repair PDF');
  await expect(engineNote(page)).toContainText('Damage found and rebuilt');
  const damaged = await download(page);
  expect(damaged.name).toBe('damaged-repaired.pdf');
  expect(await check(damaged.bytes)).toBe(0);
  expect((await layout(damaged.bytes)).map(p => p.text)).toEqual(['PRIVATE_FIXTURE_two_0', 'PRIVATE_FIXTURE_two_1', 'PRIVATE_FIXTURE_two_2']);

  // The last page was cut off, so the two complete pages come back in a file with a sound trailer.
  await open(page, 'repair', 'truncated.pdf');
  await run(page, 'Repair PDF');
  await expect(engineNote(page)).toContainText('Damage found and rebuilt');
  const truncated = (await download(page)).bytes;
  expect(await check(truncated)).toBe(0);
  expect((await layout(truncated)).map(p => p.text)).toEqual(['PRIVATE_FIXTURE_two_0', 'PRIVATE_FIXTURE_two_1']);

  await open(page, 'repair', 'two.pdf');
  await run(page, 'Repair PDF');
  await expect(engineNote(page)).toContainText('No damage found, structure rewritten');

  const hopeless = info.outputPath('hopeless.pdf');
  await (await import('node:fs/promises')).writeFile(hopeless, '%PDF-1.7\nnothing but a header survived\n');
  await page.goto('/pdf/repair');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(hopeless);
  await failsWith(page, 'Repair PDF', 'This file is too damaged to read');
  await open(page, 'repair', 'protected.pdf');
  await failsWith(page, 'Repair PDF', 'Unlock it first with Unlock PDF', 'This file is locked.');
  await open(page, 'repair', 'empty.pdf');
  await expect(page.getByRole('alert')).toContainText('empty file');
  expect(problems).toEqual([]);
});
