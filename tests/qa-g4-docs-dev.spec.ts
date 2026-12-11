// QA for the document, spreadsheet, archive, text and developer tools (slice g4-docs-dev).
// Every test drives the real page and then checks the downloaded result itself.
// Fixtures come from tests/fixtures-g4-docs-dev.mjs (run `node tests/fixtures.mjs`).
import { test, expect, type Page } from '@playwright/test';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { crc32 } from 'node:zlib';

const g = (name: string) => path.resolve('tests/fixtures/g4', name);
const bytesOf = (name: string) => readFileSync(g(name));
const sha256 = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
const nfc = (value: string) => value.normalize('NFC');

let consoleProblems: string[] = [];
let checkConsole = true;
test.beforeEach(async ({ context, page }) => {
  // Same guard as tests/tools.spec.ts: nothing but plain GETs to our own origin.
  await context.route('**/*', async route => {
    const r = route.request();
    const url = new URL(r.url());
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      expect(url.origin).toBe(process.env.BASE_URL || 'http://localhost:4173');
      expect(r.method()).toBe('GET');
      expect(r.postData()).toBeNull();
      expect(url.search).toBe('');
    }
    await route.continue();
  });
  consoleProblems = [];
  checkConsole = true;
  page.on('console', message => { if (message.type() === 'error' || message.type() === 'warning') consoleProblems.push(`${message.type()}: ${message.text()}`); });
  page.on('pageerror', error => consoleProblems.push(`pageerror: ${error.message}`));
});
test.afterEach(() => { if (checkConsole) expect(consoleProblems, 'browser console must stay clean').toEqual([]); });

type Upload = string | { name: string; mimeType: string; buffer: Buffer };
async function open(page: Page, slug: string, files: Upload | Upload[]) {
  await page.goto('/' + slug);
  await page.getByLabel('Select files', { exact: true }).setInputFiles(files as string);
  await expect(page.locator('.state-label')).toHaveText(/ready|failed/);
}
const runButton = (page: Page) => page.locator('button.process-button');
async function run(page: Page) {
  await runButton(page).click();
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible({ timeout: 90000 });
}
async function runExpectingError(page: Page, text: string | RegExp) {
  await runButton(page).click();
  await expect(page.getByRole('alert')).toContainText(text, { timeout: 90000 });
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toHaveCount(0);
  // The page stays usable after a failure.
  await page.getByRole('button', { name: 'Clear files' }).click();
  await expect(page.getByRole('heading', { name: 'Drop your file here' })).toBeVisible();
}
async function download(page: Page, index = 0) {
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download', exact: true }).nth(index).click();
  const file = await event;
  return { name: file.suggestedFilename(), bytes: readFileSync((await file.path())!) };
}
const outputNames = (page: Page) => page.locator('.output-file strong').allInnerTexts();
async function downloadZip(page: Page) {
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download ZIP' }).click();
  return unzipSync(readFileSync((await (await event).path())!));
}
async function noSidewaysScroll(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.setViewportSize({ width: 1280, height: 800 });
}

// ------------------------------------------------------------------------------------------------
// Word documents
// ------------------------------------------------------------------------------------------------
const EXPECTED_TEXT = `Quarterly Report – Q3
Introduction
This is the first paragraph with bold, italic and split runs.
Name:\tAsha
Second line
తెలుగు పాఠ్యం, 中文文本, café “smart quotes” & ampersand <tag> 😀 naïve Ω
Visit the OhMyFiles site (https://ohmyfiles.com/pdf/merge?x=1&y=2) or jump to the intro.
Field link: field target (https://example.org/field?a=1&b=2) done.
Lists
- First bullet
  - Nested bullet
- Second bullet
1. Step one
2. Step two
  1. Sub step
3. Step three
Table

Item\tQty\tNotes
Widget | A\t00042\tLine one Line two
Gadget é\t7\t

Paragraph after the table.
Deep heading
Kept text. Inserted text. With a note[1].
Text box content
Reviewed by the team.

[1] This is the footnote text.
`;
const EXPECTED_MARKDOWN = `# Quarterly Report – Q3

# Introduction

This is the first paragraph with **bold**, *italic* and split runs.

Name:\tAsha${'  '}
Second line

తెలుగు పాఠ్యం, 中文文本, café “smart quotes” & ampersand \\<tag> 😀 naïve Ω

Visit [the OhMyFiles site](https://ohmyfiles.com/pdf/merge?x=1&y=2) or jump to the intro.

Field link: [field target](https://example.org/field?a=1&b=2) done.

## Lists

- First bullet
    - Nested bullet
- Second bullet

1. Step one
2. Step two
    1. Sub step
3. Step three

## Table

| Item | Qty | Notes |
| --- | --- | --- |
| Widget \\| A | 00042 | Line one<br>Line two |
| Gadget é | 7 |  |

Paragraph after the table.

### Deep heading

Kept text. Inserted text. With a note\\[1\\].

Text box content

Reviewed by the team.

---

\\[1\\] This is the footnote text.
`;

for (const [slug, id] of [['document/extract-text', 'docx-extract-text'], ['document/word-to-text', 'docx-to-text']]) {
  test(`${id}: text, lists, table, links, footnote and non-ASCII text come out exactly`, async ({ page }) => {
    await open(page, slug, g('rich.docx'));
    await run(page);
    const out = await download(page);
    expect(out.name).toBe('rich.txt');
    expect(out.bytes.toString('utf8')).toBe(EXPECTED_TEXT);
    // Deleted (tracked) text, field codes and raw XML never leak into the text.
    expect(out.bytes.toString('utf8')).not.toMatch(/Deleted text|HYPERLINK|<w:/);
  });
}

test('docx-extract-text: non-ASCII file name, and a ZIP that is not a Word document', async ({ page }) => {
  await open(page, 'document/extract-text', g('报告-résumé.docx'));
  await run(page);
  const out = await download(page);
  expect(nfc(out.name)).toBe('报告-résumé.txt');
  expect(out.bytes.toString('utf8')).toBe(EXPECTED_TEXT);
  await open(page, 'document/extract-text', g('not-a-document.docx'));
  await runExpectingError(page, 'This file has no Word content');
});

test('docx-to-markdown: headings, emphasis, nested lists, table and links as Markdown', async ({ page }) => {
  await open(page, 'document/word-to-markdown', g('rich.docx'));
  await run(page);
  const out = await download(page);
  expect(out.name).toBe('rich.md');
  expect(out.bytes.toString('utf8')).toBe(EXPECTED_MARKDOWN);
});

test('docx tools: wrong type and empty file are refused with a message', async ({ page }) => {
  await open(page, 'document/word-to-markdown', { name: 'notes.docx', mimeType: 'text/plain', buffer: Buffer.from('plain text, not a zip') });
  await expect(page.getByRole('alert')).toContainText('does not look like a DOCX');
  await expect(runButton(page)).toBeDisabled();
  await page.getByRole('button', { name: 'Clear files' }).click();
  await open(page, 'document/word-to-markdown', { name: 'empty.docx', mimeType: 'application/zip', buffer: Buffer.alloc(0) });
  await expect(page.getByRole('alert')).toContainText('empty file');
  await page.getByRole('button', { name: 'Clear files' }).click();
  await open(page, 'document/word-to-markdown', { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]) });
  await expect(page.getByRole('alert')).toContainText('UNSUPPORTED_FORMAT');
});

test('doc-metadata: shows author, dates, company, custom properties and hidden details', async ({ page }) => {
  await open(page, 'document/metadata', g('rich.docx'));
  await run(page);
  const report = JSON.parse((await download(page)).bytes.toString('utf8'));
  expect(report.kind).toBe('Word document');
  expect(report.summary).toMatchObject({ author: 'Asha Rao', lastModifiedBy: 'Ravi Kümar', created: '2026-01-15T08:30:00Z', modified: '2026-03-04T10:06:00Z', company: 'Acme Holdings Pvt Ltd' });
  expect(report.summary.peopleNamed).toEqual(['Asha Rao', 'Ravi Kümar', 'Meera Nair']);
  expect(report.properties.core).toMatchObject({ title: 'Quarterly Report & Plan', keywords: 'secret, budget, Q3', revision: '17' });
  expect(report.properties.app).toMatchObject({ Template: 'Confidential-Template.dotm', TotalTime: '412', Manager: 'Meera Nair' });
  expect(report.properties.custom).toEqual({ Client: 'Globex Secret Client', 'Case number': '90210' });
  expect(report.hidden).toMatchObject({ comments: 1, trackedChanges: 2, reviewAuthors: ['Asha Rao'], customXmlParts: 1, thumbnail: true, macros: false });

  await open(page, 'document/metadata', g('rich.xlsx'));
  await run(page);
  const sheet = JSON.parse((await download(page)).bytes.toString('utf8'));
  expect(sheet.kind).toBe('Excel workbook');
  expect(sheet.summary.author).toBe('Asha Rao');
  expect(sheet.hidden.hiddenSheets).toEqual(['Hidden']);
  expect(sheet.hidden.localPaths).toEqual(['C:\\Users\\asha.rao\\Documents\\Finance\\', 'file:///C:/Users/asha.rao/Budget.xlsx']);
  expect(sheet.hidden.linkedFiles).toEqual(['Budget.xlsx']);
});

/** Every internal relationship and content type override must point at a part that exists. */
function expectPackageConsistent(parts: Record<string, Uint8Array>) {
  const names = new Set(Object.keys(parts));
  for (const name of names) {
    if (!name.endsWith('.rels')) continue;
    const owner = name.replace(/(^|\/)_rels\/([^/]*)\.rels$/, '$1$2');
    for (const rel of strFromU8(parts[name]).match(/<Relationship\b[^>]*\/>/g) ?? []) {
      if (/TargetMode="External"/.test(rel)) continue;
      const target = /Target="([^"]*)"/.exec(rel)![1];
      const base = target.startsWith('/') ? [] : owner.split('/').slice(0, -1);
      for (const piece of target.replace(/^\//, '').split('/')) { if (piece === '..') base.pop(); else base.push(piece); }
      expect(names.has(base.join('/')), `${name} points at ${target}`).toBe(true);
    }
  }
  for (const override of strFromU8(parts['[Content_Types].xml']).match(/PartName="[^"]*"/g) ?? []) {
    const part = override.slice(10, -1).replace(/^\//, '');
    expect(names.has(part), `content type for ${part}`).toBe(true);
  }
}

test('doc-strip-metadata: the cleaned DOCX has no properties, custom XML or names, and the same content', async ({ page }) => {
  await open(page, 'document/strip-metadata', g('rich.docx'));
  await run(page);
  const out = await download(page);
  expect(out.name).toBe('rich-clean.docx');
  const parts = unzipSync(out.bytes);
  const names = Object.keys(parts);
  expect(names.filter(n => /^docProps\/|^customXml\//.test(n))).toEqual([]);
  expectPackageConsistent(parts);
  const everything = names.map(n => strFromU8(parts[n])).join('\n');
  for (const secret of ['Asha Rao', 'Ravi', 'Kümar', 'Acme', 'Globex', 'Meera', 'Confidential-Template', 'Hidden Custom Xml', 'docProps', 'customXml']) expect(everything).not.toContain(secret);
  // Comments and tracked changes stay, under a neutral name.
  expect(strFromU8(parts['word/comments.xml'])).toContain('w:author="Author"');
  expect(strFromU8(parts['word/comments.xml'])).toContain('Please double check the totals.');
  // The text of the document is byte for byte what it was, apart from the author attributes.
  const original = strFromU8(unzipSync(bytesOf('rich.docx'))['word/document.xml']);
  expect(strFromU8(parts['word/document.xml'])).toBe(original.replace(/w:author="Asha Rao"/g, 'w:author="Author"'));

  // The cleaned copy still opens: the metadata tool reads it and finds nothing personal, the text tool reads the same text.
  await open(page, 'document/metadata', { name: out.name, mimeType: 'application/zip', buffer: out.bytes });
  await run(page);
  const report = JSON.parse((await download(page)).bytes.toString('utf8'));
  expect(report.properties).toEqual({ core: {}, app: {}, custom: {} });
  expect(report.summary.peopleNamed).toEqual(['Author']);
  expect(report.hidden).toMatchObject({ customXmlParts: 0, thumbnail: false });
  await open(page, 'document/extract-text', { name: out.name, mimeType: 'application/zip', buffer: out.bytes });
  await run(page);
  expect((await download(page)).bytes.toString('utf8')).toBe(EXPECTED_TEXT);
});

test('doc-strip-metadata: the cleaned XLSX keeps its cells and loses names and the local path', async ({ page }) => {
  await open(page, 'document/strip-metadata', g('rich.xlsx'));
  await expect(page.getByText('Links to other files are kept, but their folder paths are removed')).toBeVisible();
  await run(page);
  const out = await download(page);
  expect(out.name).toBe('rich-clean.xlsx');
  const parts = unzipSync(out.bytes);
  expect(Object.keys(parts).filter(n => n.startsWith('docProps/'))).toEqual([]);
  expectPackageConsistent(parts);
  const workbook = strFromU8(parts['xl/workbook.xml']);
  expect(workbook).not.toContain('absPath');
  expect(workbook).not.toContain('asha.rao');
  expect(workbook).toContain('<sheet name="Sales"');
  const original = unzipSync(bytesOf('rich.xlsx'));
  for (const sheet of ['xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml', 'xl/worksheets/sheet3.xml', 'xl/sharedStrings.xml', 'xl/styles.xml']) expect(Buffer.from(parts[sheet]).equals(Buffer.from(original[sheet])), sheet).toBe(true);
  // No part of the package names a person, a company or a user folder any more, the link to another workbook included.
  expect(Object.keys(parts).map(n => strFromU8(parts[n])).join('\n')).not.toMatch(/Asha|Ravi|Acme|asha\.rao|Users/i);
  // The link itself is kept and now points at the file name only, which Excel resolves next to the workbook.
  expect(strFromU8(parts['xl/externalLinks/_rels/externalLink1.xml.rels'])).toContain('Target="Budget.xlsx" TargetMode="External"');
  expect(Buffer.from(parts['xl/externalLinks/externalLink1.xml']).equals(Buffer.from(original['xl/externalLinks/externalLink1.xml']))).toBe(true);

  // The report on the clean copy shows no local path, and still says which file the workbook links to.
  await open(page, 'document/metadata', { name: out.name, mimeType: 'application/zip', buffer: out.bytes });
  await run(page);
  const report = JSON.parse((await download(page)).bytes.toString('utf8'));
  expect(report.hidden.localPaths).toEqual([]);
  expect(report.hidden.linkedFiles).toEqual(['Budget.xlsx']);
});

test('doc-strip-metadata: every kind of file link loses its folder, web links stay', async ({ page }) => {
  // A workbook whose links cover the ways a path is written: a file URL, a drive letter, a network share, a Mac path and a relative path.
  const parts = unzipSync(bytesOf('rich.xlsx'));
  const targets = ['file:///C:/Users/asha.rao/Budget.xlsx', 'C:\\Users\\asha.rao\\Plan%202026.xlsx', '\\\\fileserver\\finance\\asha.rao\\Rates.xlsx', '/Users/asha.rao/Desktop/Mac.xlsx', '../asha.rao/Sibling.xlsx', 'Beside.xlsx', 'https://example.com/asha.rao/sheet.xlsx', 'mailto:asha.rao@example.com'];
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${targets.map((target, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLinkPath" Target="${target}" TargetMode="External"/>`).join('')}</Relationships>`;
  parts['xl/externalLinks/_rels/externalLink1.xml.rels'] = strToU8(rels);
  await open(page, 'document/strip-metadata', { name: 'links.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(zipSync(parts)) });
  await run(page);
  const clean = strFromU8(unzipSync((await download(page)).bytes)['xl/externalLinks/_rels/externalLink1.xml.rels']);
  expect([...clean.matchAll(/ Target="([^"]*)"/g)].map(match => match[1])).toEqual(['Budget.xlsx', 'Plan%202026.xlsx', 'Rates.xlsx', 'Mac.xlsx', 'Sibling.xlsx', 'Beside.xlsx', 'https://example.com/asha.rao/sheet.xlsx', 'mailto:asha.rao@example.com']);
});

test('keep going: follow-on tools fit what the tool wrote', async ({ page }) => {
  const chips = () => page.locator('.continue-chip').allInnerTexts();
  // Plain text taken out of a document is prose: text tools are offered, spreadsheet tools are not.
  await open(page, 'document/word-to-text', g('rich.docx'));
  await run(page);
  await expect(page.locator('.continue-with h3')).toHaveText('Keep going with this file');
  const afterText = await chips();
  expect(afterText).toEqual(expect.arrayContaining(['Search Large Text', 'Summarize Document']));
  expect(afterText).not.toEqual(expect.arrayContaining(['CSV to Workbook']));
  expect(afterText).not.toEqual(expect.arrayContaining(['Filter Spreadsheet Data']));
  // A CSV is a table: the spreadsheet tools come first.
  await open(page, 'document/sheet-to-csv', g('rich.xlsx'));
  await page.getByLabel('Sheet name or number (blank = every sheet)').fill('Sales');
  await run(page);
  expect((await chips()).slice(0, 2).sort()).toEqual(['CSV to Workbook', 'Filter Spreadsheet Data']);
  // Reports about a file (properties, checksums) have no follow-on tool.
  for (const [slug, file] of [['document/metadata', 'rich.docx'], ['dev/hash', 'data.csv'], ['document/workbook-inspect', 'rich.xlsx']]) {
    await open(page, slug, g(file));
    await run(page);
    await expect(page.locator('.output-file'), slug).toHaveCount(1);
    await expect(page.locator('.continue-with'), slug).toHaveCount(0);
  }
});

test('doc-preview-print: the preview renders on the page and the print button prints only the document', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { printCalls: unknown[] }).printCalls = [];
    window.print = () => {
      const root = document.querySelector('.doc-print-root');
      (window as unknown as { printCalls: unknown[] }).printCalls.push({
        bodyClass: document.body.className,
        hasRoot: !!root,
        text: root?.shadowRoot?.textContent ?? '',
        rootIsDirectChild: root?.parentElement === document.body,
      });
      window.dispatchEvent(new Event('afterprint'));
    };
  });
  await open(page, 'document/preview-print', g('rich.docx'));
  await run(page);
  const paper = page.getByTestId('doc-preview-paper');
  await expect(paper.locator('h1').first()).toHaveText('Quarterly Report – Q3');
  await expect(paper.locator('h2')).toHaveText(['Lists', 'Table']);
  await expect(paper.locator('h3')).toHaveText('Deep heading');
  await expect(paper.locator('ul > li').first()).toContainText('First bullet');
  await expect(paper.locator('ul ul > li')).toHaveText('Nested bullet');
  await expect(paper.locator('ol > li').first()).toContainText('Step one');
  await expect(paper.locator('table tr')).toHaveCount(3);
  await expect(paper.locator('table tr').nth(1).locator('td')).toHaveText(['Widget | A', '00042', /Line one\s*Line two/]);
  await expect(paper.locator('strong').first()).toHaveText('bold');
  await expect(paper.locator('a').first()).toHaveAttribute('href', 'https://ohmyfiles.com/pdf/merge?x=1&y=2');
  await expect(paper).toContainText('తెలుగు పాఠ్యం, 中文文本');
  // The document is really painted: it has size and its heading is on screen.
  expect((await paper.boundingBox())!.height).toBeGreaterThan(200);
  await expect(paper.locator('h1').first()).toBeVisible();

  await page.getByRole('button', { name: 'Print or save as PDF' }).click();
  const calls = await page.evaluate(() => (window as unknown as { printCalls: { bodyClass: string; hasRoot: boolean; text: string; rootIsDirectChild: boolean }[] }).printCalls);
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({ hasRoot: true, rootIsDirectChild: true });
  expect(calls[0].bodyClass).toContain('printing-document');
  expect(calls[0].text).toContain('Paragraph after the table.');
  // After printing, the page is back to normal.
  await expect(page.locator('.doc-print-root')).toHaveCount(0);
  expect(await page.evaluate(() => document.body.classList.contains('printing-document'))).toBe(false);
  await noSidewaysScroll(page);

  // In print layout everything except the document is hidden.
  await page.evaluate(() => { const holder = document.createElement('div'); holder.className = 'doc-print-root'; holder.textContent = 'PRINT ROOT'; document.body.append(holder); document.body.classList.add('printing-document'); });
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.doc-print-root')).toBeVisible();
  await expect(page.locator('#root')).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => { document.querySelector('.doc-print-root')?.remove(); document.body.classList.remove('printing-document'); });

  // The downloaded page stands on its own: no scripts, no remote files, and it prints to a real PDF.
  const out = await download(page);
  expect(out.name).toBe('rich-preview.html');
  const html = out.bytes.toString('utf8');
  expect(html).not.toMatch(/<script|<link|<img|src=/i);
  const sheet = await page.context().newPage();
  await sheet.setContent(html);
  await expect(sheet.locator('table td').first()).toHaveText('Item');
  const pdf = await PDFDocument.load(await sheet.pdf({ format: 'A4' }));
  expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);
  const { width, height } = pdf.getPage(0).getSize();
  expect(Math.abs(width - 595.28)).toBeLessThan(1.5);
  expect(Math.abs(height - 841.89)).toBeLessThan(1.5);
  await sheet.close();
});

// ------------------------------------------------------------------------------------------------
// Workbooks and delimited text
// ------------------------------------------------------------------------------------------------
const SALES_CSV = [
  'Region,Units,Price,Total,Shipped,When,Ratio,Flag,Status,Note' + ','.repeat(18),
  'North,120,19.99,2398.8,2025-03-15,2025-03-15 14:30:00,0.25,TRUE,Paid,00123' + ','.repeat(18),
  '"South, ""East"" & West",-42.5,0.1,-4.25,2000-01-01,18:00:00,0.01,FALSE,#DIV/0!,"Multi\nline"' + ','.repeat(18),
  'Montréal 東京 తెలుగు,12345678901234,,North-x,1900-02-28,,,,,"\'=HYPERLINK(""http://evil.example"",""click"")"' + ','.repeat(18),
  'Rich text cell,東京,inline text,,,,,,,"\'+SUM(1,1)"' + ','.repeat(18),
  "'-2+3,'@cmd,,2026-02-28" + ','.repeat(24),
  ',,,12345678901311.5' + ','.repeat(24) + '7',
].join('\r\n') + '\r\n';

test('sheet-inspect: sheets in workbook order with sizes, formulas, dates, hidden state and links', async ({ page }) => {
  await open(page, 'document/workbook-inspect', g('rich.xlsx'));
  await run(page);
  const report = JSON.parse((await download(page)).bytes.toString('utf8'));
  expect(report.sheetCount).toBe(3);
  expect(report.sheets.map((s: { name: string }) => s.name)).toEqual(['Sales', 'Données 数据', 'Hidden']);
  expect(report.sheets[0]).toMatchObject({ visibility: 'visible', rows: 7, columns: 28, filledCells: 44, formulaCells: 5, hasFormulas: true, dateCells: 6, mergedRanges: 1 });
  expect(report.sheets[1]).toMatchObject({ rows: 4, columns: 2, formulaCells: 0, hasFormulas: false });
  expect(report.sheets[2]).toMatchObject({ visibility: 'hidden', rows: 1, columns: 1 });
  expect(report).toMatchObject({ definedNames: ['TaxRate'], dateSystem: '1900', hasMacros: false, hasExternalLinks: true, externalLinkCount: 1 });
  expect(report.properties.core.creator).toBe('Asha Rao');
  await open(page, 'document/workbook-inspect', g('not-a-workbook.xlsx'));
  await runExpectingError(page, 'This file has no workbook inside');
});

test('xlsx-to-csv: every sheet by default, with dates, numbers, formulas, quoting and the formula guard', async ({ page }) => {
  await open(page, 'document/sheet-to-csv', g('rich.xlsx'));
  await expect(page.getByLabel('Sheet name or number')).toHaveValue('');
  await expect(page.getByLabel(/Safe export/)).toBeChecked();
  await run(page);
  expect((await outputNames(page)).map(nfc)).toEqual(['rich-Sales.csv', 'rich-Données 数据.csv', 'rich-Hidden.csv']);
  expect((await download(page, 0)).bytes.toString('utf8')).toBe(SALES_CSV);
  expect((await download(page, 1)).bytes.toString('utf8')).toBe('Ville,Population\r\nMontréal 東京 తెలుగు,1780000\r\n,\r\nafter a blank row,\r\n');
  expect((await download(page, 2)).bytes.toString('utf8')).toBe('only on hidden sheet\r\n');
});

test('xlsx-to-csv: one sheet by name or number, safe export off, and an unknown sheet', async ({ page }) => {
  await open(page, 'document/sheet-to-csv', g('rich.xlsx'));
  await page.getByLabel('Sheet name or number').fill('données 数据');
  await run(page);
  expect((await outputNames(page)).map(nfc)).toEqual(['rich-Données 数据.csv']);
  expect((await download(page)).bytes.toString('utf8')).toContain('Montréal 東京 తెలుగు,1780000');

  await open(page, 'document/sheet-to-csv', g('rich.xlsx'));
  await page.getByLabel('Sheet name or number').fill('1');
  await page.getByLabel(/Safe export/).uncheck();
  await run(page);
  expect(await outputNames(page)).toEqual(['rich-Sales.csv']);
  // Without the guard the cells are exported exactly as stored.
  expect((await download(page)).bytes.toString('utf8')).toBe(SALES_CSV.replace(/'(?=[=+\-@])/g, ''));

  await open(page, 'document/sheet-to-csv', g('rich.xlsx'));
  await page.getByLabel('Sheet name or number').fill('Nope');
  await runExpectingError(page, 'There is no sheet "Nope" in this workbook. The sheets are: 1. Sales, 2. Données 数据, 3. Hidden.');
});

/** Reads the first sheet of a workbook made by CSV to Workbook without using any app code. */
function readTextWorkbook(bytes: Uint8Array): string[][] {
  const parts = unzipSync(bytes);
  expect(Object.keys(parts)).toEqual(expect.arrayContaining(['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/worksheets/sheet1.xml']));
  const xml = strFromU8(parts['xl/worksheets/sheet1.xml']);
  expect(xml).not.toMatch(/<f[ >]/); // no formulas, ever
  const rows: string[][] = [];
  const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  for (const row of xml.match(/<row\b[\s\S]*?<\/row>|<row\b[^>]*\/>/g) ?? []) {
    const cells: string[] = [];
    for (const cell of row.matchAll(/<c r="([A-Z]+)\d+" s="1" t="inlineStr"><is><t xml:space="preserve">([\s\S]*?)<\/t><\/is><\/c>/g)) {
      let column = 0;
      for (const ch of cell[1]) column = column * 26 + ch.charCodeAt(0) - 64;
      cells[column - 1] = decode(cell[2]);
    }
    rows.push(Array.from(cells, c => c ?? ''));
  }
  return rows;
}
const csvRows: string[][] = JSON.parse(readFileSync(g('csv-rows.json'), 'utf8'));
const padRows = (rows: string[][]) => rows.map(r => { const copy = [...r]; while (copy.length && copy[copy.length - 1] === '') copy.pop(); return copy; });

test('csv-to-xlsx: CSV, TSV, semicolon, BOM, Latin-1 and UTF-16 input become text cells with the same values', async ({ page }) => {
  for (const [file, expected] of [
    ['data.csv', csvRows], ['data.tsv', csvRows], ['data-bom.csv', csvRows],
    ['data-semicolon.csv', csvRows.map(r => r.map(c => c.replace('-42.50', '-42,50')))],
    ['data-latin1.csv', [['name', 'city'], ['José', 'Málaga'], ['Zoë', 'Köln']]],
    ['data-utf16.csv', [['name', 'city'], ['José', '東京']]],
  ] as [string, string[][]][]) {
    await open(page, 'document/csv-to-sheet', g(file));
    await expect(page.getByLabel('Delimiter')).toHaveValue('');
    await run(page);
    const out = await download(page);
    expect(out.name).toBe(file.replace(/\.[a-z]+$/, '.xlsx'));
    expect(readTextWorkbook(out.bytes), file).toEqual(padRows(expected));
  }
});

test('csv-to-xlsx: a chosen delimiter is used, and the workbook reopens in Sheet to CSV with the same cells', async ({ page }) => {
  // With the comma forced, a tab-separated file stays one column per line.
  await open(page, 'document/csv-to-sheet', { name: 'tabs.txt', mimeType: 'text/plain', buffer: Buffer.from('a\tb\nc\td\n') });
  await page.getByLabel('Delimiter').selectOption(',');
  await run(page);
  expect(readTextWorkbook((await download(page)).bytes)).toEqual([['a\tb'], ['c\td']]);
  for (const [value, expected] of [['\t', [['a', 'b;x'], ['c', 'd']]], [';', [['a\tb', 'x'], ['c\td']]], ['|', [['a\tb;x'], ['c\td']]]] as [string, string[][]][]) {
    await open(page, 'document/csv-to-sheet', { name: 'tabs.txt', mimeType: 'text/plain', buffer: Buffer.from('a\tb;x\nc\td\n') });
    await page.getByLabel('Delimiter').selectOption(value);
    await run(page);
    expect(readTextWorkbook((await download(page)).bytes)).toEqual(expected);
  }

  await open(page, 'document/csv-to-sheet', g('data.csv'));
  await run(page);
  const workbook = await download(page);
  await open(page, 'document/sheet-to-csv', { name: 'data.xlsx', mimeType: 'application/zip', buffer: workbook.bytes });
  await page.getByLabel(/Safe export/).uncheck();
  await run(page);
  const csv = await download(page);
  expect(csv.name).toBe('data-data.csv');
  // Same cells as the original CSV, written with the same quoting rules.
  expect(csv.bytes.toString('utf8')).toBe(bytesOf('data.csv').toString('utf8'));
});

test('csv-filter: all rows by default, exact copy of the data', async ({ page }) => {
  await open(page, 'text/filter-csv', g('data.csv'));
  await expect(page.getByLabel('Match mode')).toHaveValue('contains');
  await expect(page.getByLabel('First row is a header')).toBeChecked();
  await run(page);
  const out = await download(page);
  expect(out.name).toBe('data-filtered.csv');
  // No added comment lines, no apostrophes, nothing retyped.
  expect(out.bytes.toString('utf8')).toBe(bytesOf('data.csv').toString('utf8'));
});

test('csv-filter: text, column, match modes, kept columns, delimiters and header option', async ({ page }) => {
  const filter = async (file: string, setup: () => Promise<void>) => { await open(page, 'text/filter-csv', g(file)); await setup(); await run(page); return download(page); };
  const text = page.getByLabel('Filter text (blank = all rows)');
  const column = page.getByLabel('Column to search');
  const mode = page.getByLabel('Match mode');

  let out = await filter('data.csv', async () => { await text.fill('ALICE'); });
  expect(out.bytes.toString('utf8')).toBe('id,name,city,amount,joined,note\r\n00123,Alice,Montréal,-42.50,2026-03-01,"hello, world"\r\n00300,alice cooper,Paris,+7,1-2,=SUM(A1:A2)\r\n');

  out = await filter('data.csv', async () => { await text.fill('paris'); await column.fill('City'); await mode.selectOption('equals'); await page.getByLabel('Columns to keep').fill('id, name,6'); });
  expect(out.bytes.toString('utf8')).toBe('id,name,note\r\n00300,alice cooper,=SUM(A1:A2)\r\n00302,Eve,  padded  \r\n');

  out = await filter('data.csv', async () => { await text.fill('alice'); await column.fill('2'); await mode.selectOption('equals'); });
  expect(out.bytes.toString('utf8')).toBe('id,name,city,amount,joined,note\r\n00123,Alice,Montréal,-42.50,2026-03-01,"hello, world"\r\n');

  out = await filter('data-semicolon.csv', async () => { await text.fill('ali'); await column.fill('name'); await mode.selectOption('starts'); });
  expect(out.bytes.toString('utf8')).toBe('id;name;city;amount;joined;note\r\n00123;Alice;Montréal;-42,50;2026-03-01;hello, world\r\n00300;alice cooper;Paris;+7;1-2;=SUM(A1:A2)\r\n');

  out = await filter('data-bom.csv', async () => { await text.fill('a'); await column.fill('city'); await mode.selectOption('excludes'); await page.getByLabel('Columns to keep').fill('name,city'); });
  expect(out.bytes.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
  expect(out.bytes.subarray(3).toString('utf8')).toBe('name,city\r\nBob,東京\r\nChandra,హైదరాబాద్\r\nDee,\r\n');

  out = await filter('data.tsv', async () => { await text.fill('two\nlines'.slice(0, 3)); await column.fill('note'); });
  expect(out.name).toBe('data-filtered.tsv');
  expect(out.bytes.toString('utf8')).toBe('id\tname\tcity\tamount\tjoined\tnote\r\n00201\tChandra\tహైదరాబాద్\t12345678901234567890\t\t"two\nlines"\r\n');

  // Without a header the first row is data like any other, and columns go by number.
  out = await filter('data.csv', async () => { await text.fill('id'); await page.getByLabel('First row is a header').uncheck(); await column.fill('1'); });
  expect(out.bytes.toString('utf8')).toBe('id,name,city,amount,joined,note\r\n');

  // A forced delimiter is respected.
  out = await filter('data-semicolon.csv', async () => { await text.fill('00123;alice'); await page.getByLabel('Delimiter').selectOption(','); });
  expect(out.bytes.toString('utf8')).toBe('id;name;city;amount;joined;note\r\n00123;Alice;Montréal;-42,50;2026-03-01;hello, world\r\n');
});

test('csv-filter: unknown columns and filters without a match say so', async ({ page }) => {
  await open(page, 'text/filter-csv', g('data.csv'));
  await page.getByLabel('Filter text (blank = all rows)').fill('paris');
  await page.getByLabel('Column to search').fill('nope');
  await runExpectingError(page, 'There is no column called "nope". The columns are: id, name, city, amount, joined, note.');
  await open(page, 'text/filter-csv', g('data.csv'));
  await page.getByLabel('Columns to keep').fill('id,9');
  await runExpectingError(page, 'There is no column called "9"');
  await open(page, 'text/filter-csv', g('data.csv'));
  await page.getByLabel('Filter text (blank = all rows)').fill('zzz');
  await runExpectingError(page, 'No rows match "zzz". Nothing to export.');
});

// ------------------------------------------------------------------------------------------------
// Archives
// ------------------------------------------------------------------------------------------------
const tree: Record<string, { size: number; sha256: string }> = JSON.parse(readFileSync(g('tree.json'), 'utf8'));
const treeNames = Object.keys(tree).map(nfc).sort();
const ustarNames = treeNames.filter(n => /^(readme\.txt|docs\/|bin\/|empty\.txt|a-very-long)/.test(n));

for (const [file, kind, expectedNames] of [
  ['tree.zip', 'zip', treeNames], ['tree-system.zip', 'zip', treeNames], ['tree.tar', 'tar', treeNames], ['tree-gnu.tar', 'tar', treeNames],
  ['tree-ustar.tar', 'tar', ustarNames], ['tree.tgz', 'tar.gz', treeNames], ['tree.tar.gz', 'tar.gz', treeNames], ['tree-wrong-extension.zip', 'tar.gz', treeNames],
] as [string, string, string[]][]) {
  test(`archive-inspect and archive-extract: ${file} lists and unpacks every file with its folder and name`, async ({ page }) => {
    await open(page, 'archive/inspect', g(file));
    await run(page);
    const report = JSON.parse((await download(page)).bytes.toString('utf8'));
    expect(report.kind).toBe(kind);
    expect(report.safeToExtract).toBe(true);
    const listed = report.entries.filter((e: { type: string }) => e.type === 'file');
    expect(listed.map((e: { name: string }) => nfc(e.name)).sort()).toEqual(expectedNames);
    for (const entry of listed) expect(entry.size, entry.name).toBe(tree[Object.keys(tree).find(n => nfc(n) === nfc(entry.name))!].size);
    expect(report.entryCount).toBe(expectedNames.length);
    expect(report.totalUncompressed).toBe(expectedNames.reduce((n, name) => n + tree[Object.keys(tree).find(k => nfc(k) === name)!].size, 0));
    if (expectedNames === treeNames) {
      expect(report.entries.some((e: { name: string; type: string }) => e.type === 'folder' && e.name.replace(/\/$/, '') === 'empty-folder')).toBe(true);
      expect(report.programsAndScripts).toEqual(['scripts/run.bat']);
    }

    await open(page, 'archive/extract', g(file));
    await run(page);
    expect((await outputNames(page)).map(nfc).sort()).toEqual(expectedNames);
    // "Download ZIP" keeps the folders. Every file is byte for byte the original.
    const unpacked = await downloadZip(page);
    expect(Object.keys(unpacked).map(nfc).sort()).toEqual(expectedNames);
    for (const [name, data] of Object.entries(unpacked)) expect(sha256(data), name).toBe(tree[Object.keys(tree).find(n => nfc(n) === nfc(name))!].sha256);
    // A single download uses the file's own name, without the folder.
    const single = await download(page, (await outputNames(page)).findIndex(n => n === 'docs/deep/er/notes.txt'));
    expect(single.name).toBe('notes.txt');
    expect(single.bytes.toString('utf8')).toBe('Nested three levels.\n');
  });
}

test('archive tools: a plain .gz unpacks to its original name and content', async ({ page }) => {
  await open(page, 'archive/inspect', g('notes.txt.gz'));
  await run(page);
  const report = JSON.parse((await download(page)).bytes.toString('utf8'));
  expect(report).toMatchObject({ kind: 'gzip', entryCount: 1, safeToExtract: true });
  expect(report.entries).toEqual([{ name: 'notes.txt', size: 61, type: 'file', compressedSize: bytesOf('notes.txt.gz').length }]);
  await open(page, 'archive/extract', g('notes.txt.gz'));
  await run(page);
  let out = await download(page);
  expect(out.name).toBe('notes.txt');
  expect(out.bytes.toString('utf8')).toBe('A single gzipped text file.\nSecond line with unicode: 東京\n');
  // The name stored inside the gzip header wins over the name of the .gz file.
  await open(page, 'archive/extract', g('renamed.gz'));
  await run(page);
  out = await download(page);
  expect(out.name).toBe('original-name.csv');
  expect(out.bytes.toString('utf8')).toBe('The gzip header still knows my real name.\n');
});

test('archive-extract: path traversal is refused in ZIP, TAR and TGZ, and inspect reports it', async ({ page }) => {
  for (const [file, shown] of [['evil.tar', '"../../escape.txt"'], ['evil.tgz', '"../../escape.txt"'], ['evil-absolute.zip', '"/etc/passwd-fixture"'], ['evil-backslash.zip', '"..\\..\\windows.txt"'], ['../evil.zip', '"../evil.txt"']]) {
    await open(page, 'archive/extract', g(file));
    await runButton(page).click();
    await expect(page.getByRole('alert')).toContainText('UNSAFE_PATH');
    await expect(page.getByRole('alert')).toContainText(`${shown} points outside the folder the archive is unpacked into`);
    await expect(page.getByRole('alert')).toContainText('Nothing was extracted.');
    await expect(page.locator('.output-file')).toHaveCount(0);
  }
  await open(page, 'archive/inspect', g('evil.tar'));
  await run(page);
  const report = JSON.parse((await download(page)).bytes.toString('utf8'));
  expect(report.safeToExtract).toBe(false);
  expect(report.problems[0]).toContain('UNSAFE_PATH');
  expect(report.entries).toEqual([{ name: 'ok.txt', size: 5, type: 'file' }, { name: '../../escape.txt', size: 8, type: 'file', unsafePath: true }]);
});

test('archive-extract: decompression bombs, too many entries and locked ZIPs are refused; small compressible files are not', async ({ page }) => {
  await open(page, 'archive/extract', g('bomb.zip'));
  await runExpectingError(page, 'This archive grows 1,021 times when unpacked (30 MB in total). That is the pattern of a decompression bomb. Nothing was extracted.');
  for (const file of ['bomb.gz', 'bomb.tgz']) {
    await open(page, 'archive/extract', g(file));
    await runExpectingError(page, 'This archive grows more than 100 times when unpacked. That is the pattern of a decompression bomb, so nothing was extracted.');
  }
  await open(page, 'archive/extract', g('many.zip'));
  await runExpectingError(page, 'This archive has 1,001 entries. The limit is 1,000. Nothing was extracted.');
  await open(page, 'archive/extract', g('encrypted.zip'));
  await runExpectingError(page, 'This archive is locked with a password. Locked ZIP files cannot be unpacked here. Nothing was extracted.');

  // Inspect can still list a ZIP bomb and a locked ZIP, because listing unpacks nothing.
  await open(page, 'archive/inspect', g('bomb.zip'));
  await run(page);
  let report = JSON.parse((await download(page)).bytes.toString('utf8'));
  expect(report).toMatchObject({ safeToExtract: false, totalUncompressed: 30 * 1024 * 1024 });
  expect(report.problems[0]).toContain('decompression bomb');
  await open(page, 'archive/inspect', g('encrypted.zip'));
  await run(page);
  report = JSON.parse((await download(page)).bytes.toString('utf8'));
  expect(report.safeToExtract).toBe(false);
  expect(report.entries.map((e: { name: string; passwordProtected?: boolean }) => [e.name, e.passwordProtected])).toEqual([['readme.txt', true], ['docs/guide.md', true]]);
  await open(page, 'archive/inspect', g('many.zip'));
  await run(page);
  report = JSON.parse((await download(page)).bytes.toString('utf8'));
  expect(report).toMatchObject({ safeToExtract: false, entryCount: 1001, truncated: true });
  expect(report.entries).toHaveLength(1000);

  // 1 MB of zeros packs 900 times smaller. It is harmless and must extract.
  await open(page, 'archive/extract', g('compressible.zip'));
  await run(page);
  const out = await download(page);
  expect(out.name).toBe('zeros-1mb.bin');
  expect(out.bytes.length).toBe(1024 * 1024);
  expect(out.bytes.every(b => b === 0)).toBe(true);
});

test('archive tools: damaged, unsupported and mislabelled files give a clear message', async ({ page }) => {
  await open(page, 'archive/extract', g('truncated.zip'));
  await runExpectingError(page, 'This ZIP file is damaged or incomplete');
  await open(page, 'archive/extract', g('truncated.tgz'));
  await runExpectingError(page, 'This GZIP file is damaged or incomplete');
  await open(page, 'archive/inspect', g('truncated.tgz'));
  await runExpectingError(page, 'This GZIP file is damaged or incomplete');
  for (const slug of ['archive/inspect', 'archive/extract']) {
    await open(page, slug, g('seven.7z'));
    await expect(page.getByRole('alert')).toContainText('UNSUPPORTED_FORMAT');
    await expect(runButton(page)).toBeDisabled();
    await page.getByRole('button', { name: 'Clear files' }).click();
    await open(page, slug, g('text-pretending.zip'));
    await expect(page.getByRole('alert')).toContainText('Only .zip, .tar, .gz and .tgz are supported');
    await expect(runButton(page)).toBeDisabled();
  }
  // A 7z file renamed to .tar gets past the name check and is named for what it is.
  await open(page, 'archive/extract', { name: 'renamed.tar', mimeType: 'application/x-tar', buffer: bytesOf('seven.7z') });
  await runExpectingError(page, 'This is a 7z archive. This tool opens ZIP, TAR, GZ and TGZ only.');
});

// ------------------------------------------------------------------------------------------------
// Text search and compare
// ------------------------------------------------------------------------------------------------
const logLines = readFileSync(g('big.log'), 'utf8').split('\n').slice(0, -1);
const logCounts: { lines: number } = JSON.parse(readFileSync(g('big-log-counts.json'), 'utf8'));
function expectedSearch(file: string, description: string, encoding: string, lines: string[], matches: (line: string) => boolean) {
  const hits = lines.map((line, i) => [i + 1, line] as const).filter(([, line]) => matches(line));
  const listed = hits.slice(0, 1000);
  return `Search results for ${file}\nSearched for: ${description}\nEncoding: ${encoding}\nLines scanned: ${lines.length}\nMatching lines: ${hits.length}${hits.length > listed.length ? ` (the first ${listed.length} are listed)` : ''}\n---\n${listed.map(([n, line]) => `L${n}: ${line}\n`).join('')}`;
}

test('text-search: the search term is required and checked before the run', async ({ page }) => {
  await open(page, 'text/search', g('big.log'));
  const term = page.getByLabel('Search term (required)');
  await expect(term).toHaveAttribute('required', '');
  await expect(runButton(page)).toBeDisabled();
  await expect(page.locator('.option-problem')).toHaveText('Enter a search term to start.');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await term.fill('(unclosed');
  await expect(runButton(page)).toBeEnabled();
  await expect(page.locator('.option-problem')).toHaveCount(0);
  await page.getByLabel('Regular expression').check();
  await expect(runButton(page)).toBeDisabled();
  await expect(page.locator('.option-problem')).toHaveText('That regular expression is not valid: Unterminated group.');
  await term.fill('(closed)');
  await expect(runButton(page)).toBeEnabled();
  await noSidewaysScroll(page);
});

test('text-search: plain text, case option and regular expressions on a 60,000 line log', async ({ page }) => {
  const search = async (query: string, options: { regex?: boolean; matchCase?: boolean }) => {
    await open(page, 'text/search', g('big.log'));
    await page.getByLabel('Search term (required)').fill(query);
    if (options.regex) await page.getByLabel('Regular expression').check();
    if (options.matchCase) await page.getByLabel('Case-sensitive').check();
    await run(page);
    const out = await download(page);
    expect(out.name).toBe('big-search.txt');
    return out.bytes.toString('utf8');
  };
  expect(logLines.length).toBe(logCounts.lines);
  let text = await search('ERROR', {});
  expect(text).toBe(expectedSearch('big.log', 'ERROR (plain text, ignoring case)', 'UTF-8', logLines, l => l.toLowerCase().includes('error')));
  expect(text).toMatch(/\nMatching lines: 17\d\d\d \(the first 1000 are listed\)\n/);
  text = await search('ERROR', { matchCase: true });
  expect(text).toBe(expectedSearch('big.log', 'ERROR (plain text, matching case)', 'UTF-8', logLines, l => l.includes('ERROR')));
  // Plain text means plain text: regex characters are literal.
  text = await search('(usd) $4.50 [OK]', {});
  expect(text).toBe(expectedSearch('big.log', '(usd) $4.50 [OK] (plain text, ignoring case)', 'UTF-8', logLines, l => l.includes('(USD) $4.50 [ok]')));
  expect(text).toContain('Matching lines: 1\n---\nL31338: NEEDLE-7f3a');
  const pattern = 'error request \\d+ from 10\\.\\d+\\.\\d+\\.\\d+ took [1-3]\\d\\dms$';
  text = await search(pattern, { regex: true });
  expect(text).toBe(expectedSearch('big.log', `${pattern} (regular expression, ignoring case)`, 'UTF-8', logLines, l => new RegExp(pattern, 'i').test(l)));
  text = await search(pattern, { regex: true, matchCase: true });
  expect(text).toBe(expectedSearch('big.log', `${pattern} (regular expression, matching case)`, 'UTF-8', logLines, l => new RegExp(pattern).test(l)));
  text = await search('ユーザー café', {});
  expect(text).toContain('Matching lines: 8\n');
  text = await search('zzz-not-there', {});
  expect(text).toBe(expectedSearch('big.log', 'zzz-not-there (plain text, ignoring case)', 'UTF-8', logLines, () => false));
});

test('text-search: UTF-16, Latin-1 and Windows line endings are read correctly', async ({ page }) => {
  const search = async (file: string) => { await open(page, 'text/search', g(file)); await page.getByLabel('Search term (required)').fill('error'); await run(page); return (await download(page)).bytes.toString('utf8'); };
  expect(await search('utf16.txt')).toBe('Search results for utf16.txt\nSearched for: error (plain text, ignoring case)\nEncoding: UTF-16 LE\nLines scanned: 3\nMatching lines: 1\n---\nL2: ERROR ünïcode 東京\n');
  expect(await search('latin1.txt')).toBe('Search results for latin1.txt\nSearched for: error (plain text, ignoring case)\nEncoding: Windows-1252 (guessed, because the file is not valid UTF-8; some characters may be shown wrongly)\nLines scanned: 3\nMatching lines: 2\n---\nL1: café ERROR one\nL3: naïve error two\n');
  expect(await search('crlf.log')).toBe('Search results for crlf.log\nSearched for: error (plain text, ignoring case)\nEncoding: UTF-8\nLines scanned: 3\nMatching lines: 1\n---\nL2: ERROR second line\n');
});

test('text-diff: the result is a real unified diff that turns the first file into the second', async ({ page }) => {
  await open(page, 'text/compare', [g('diff-a.txt'), g('diff-b.txt')]);
  await run(page);
  const out = await download(page);
  expect(out.name).toBe('diff-a-diff.txt');
  const text = out.bytes.toString('utf8');
  expect(text).toContain('Comparing diff-a.txt (12 lines) with diff-b.txt (12 lines)\n3 lines only in diff-a.txt, 3 lines only in diff-b.txt, 9 lines the same.\nRepeated lines: 1 in diff-a.txt, 0 in diff-b.txt.\n');
  expect(text).toContain('--- diff-a.txt\n+++ diff-b.txt\n@@ -1,12 +1,12 @@\n title\n alpha\n-beta\n+BETA\n gamma\n-delta\n epsilon\n same 1\n same 2\n dup\n-dup\n+inserted ü\n zeta\n+eta\n end\n');
  // Proof with the system patch tool: applying the diff to the first file gives the second.
  const dir = mkdtempSync(path.join(tmpdir(), 'g4-diff-'));
  writeFileSync(path.join(dir, 'diff-a.txt'), bytesOf('diff-a.txt'));
  writeFileSync(path.join(dir, 'change.diff'), out.bytes);
  execFileSync('patch', ['-s', 'diff-a.txt', 'change.diff'], { cwd: dir });
  expect(readFileSync(path.join(dir, 'diff-a.txt'), 'utf8')).toBe(bytesOf('diff-b.txt').toString('utf8'));
});

test('text-diff: a large change far apart makes separate hunks that still apply', async ({ page }) => {
  const before = Array.from({ length: 4000 }, (_, i) => `line ${i}`);
  const after = [...before];
  after[10] = 'changed near the top';
  after.splice(2000, 3);
  after.splice(3500, 0, 'added near the end', 'and one more');
  after.push('last line without newline');
  const a = Buffer.from(before.join('\n') + '\n');
  const b = Buffer.from(after.join('\n'));
  await open(page, 'text/compare', [{ name: 'before.log', mimeType: 'text/plain', buffer: a }, { name: 'after.log', mimeType: 'text/plain', buffer: b }]);
  await run(page);
  const out = await download(page);
  const text = out.bytes.toString('utf8');
  expect(text).toContain('4 lines only in before.log, 4 lines only in after.log, 3,996 lines the same.');
  expect(text.match(/^@@ /gm)).toHaveLength(4);
  expect(text).toContain('\\ No newline at end of file');
  const dir = mkdtempSync(path.join(tmpdir(), 'g4-diff-'));
  writeFileSync(path.join(dir, 'before.log'), a);
  writeFileSync(path.join(dir, 'change.diff'), out.bytes);
  execFileSync('patch', ['-s', 'before.log', 'change.diff'], { cwd: dir });
  expect(readFileSync(path.join(dir, 'before.log')).equals(b)).toBe(true);

  // A change at the top plus a missing final newline: the last line is still reported.
  await open(page, 'text/compare', [{ name: 'one.txt', mimeType: 'text/plain', buffer: Buffer.from('a\nb\nc\nd\ne\nf\ng\nh\ni\nj\n') }, { name: 'two.txt', mimeType: 'text/plain', buffer: Buffer.from('A\nb\nc\nd\ne\nf\ng\nh\ni\nj') }]);
  await run(page);
  const small = await download(page);
  writeFileSync(path.join(dir, 'one.txt'), 'a\nb\nc\nd\ne\nf\ng\nh\ni\nj\n');
  writeFileSync(path.join(dir, 'small.diff'), small.bytes);
  execFileSync('patch', ['-s', 'one.txt', 'small.diff'], { cwd: dir });
  expect(readFileSync(path.join(dir, 'one.txt'), 'utf8')).toBe('A\nb\nc\nd\ne\nf\ng\nh\ni\nj');
});

test('text-diff: same text, different line endings, and the two-file rule', async ({ page }) => {
  await open(page, 'text/compare', [g('diff-a.txt'), g('diff-a-crlf.txt')]);
  await run(page);
  expect((await download(page)).bytes.toString('utf8')).toBe('Comparing diff-a.txt (12 lines) with diff-a-crlf.txt (12 lines)\nThe files have the same text.\nRepeated lines: 1 in diff-a.txt, 1 in diff-a-crlf.txt.\nLine endings differ: diff-a.txt uses Unix (LF) and diff-a-crlf.txt uses Windows (CRLF). Line endings were ignored in this comparison.\n');
  // The order of the two files is the direction of the diff: swapping them swaps - and +.
  await open(page, 'text/compare', [g('diff-a.txt'), g('diff-b.txt')]);
  await page.getByRole('button', { name: 'Move diff-a.txt down' }).click();
  await run(page);
  expect((await download(page)).bytes.toString('utf8')).toContain('--- diff-b.txt\n+++ diff-a.txt\n@@ -1,12 +1,12 @@\n title\n alpha\n-BETA\n+beta\n');

  await open(page, 'text/compare', g('diff-a.txt'));
  await expect(runButton(page)).toBeDisabled();
  await expect(page.locator('.option-problem')).toHaveText('Two files are needed. Choose "Replace selection" and pick both files together.');
  await open(page, 'text/compare', [g('diff-a.txt'), g('diff-b.txt'), g('crlf.log')]);
  await expect(runButton(page)).toBeDisabled();
  await expect(page.locator('.option-problem')).toContainText('Two files are needed, and 3 are selected.');
  await open(page, 'text/compare', [g('diff-a.txt'), g('data.tsv')]);
  await expect(runButton(page)).toBeEnabled();
});

// ------------------------------------------------------------------------------------------------
// Developer tools
// ------------------------------------------------------------------------------------------------
test('hash-file: every value matches Node crypto and zlib', async ({ page }) => {
  for (const file of ['random-300k.bin', 'NOEXTENSION', 'one-byte.bin', '报告-résumé.docx']) {
    const data = bytesOf(file);
    await open(page, 'dev/hash', g(file));
    await run(page);
    const text = (await download(page)).bytes.toString('utf8');
    const hash = (alg: string) => createHash(alg).update(data).digest('hex');
    expect(nfc(text.split('\n')[0])).toBe(`Hashes for ${nfc(file)} (${data.length} bytes), computed on this device`);
    expect(text).toContain(`\nSHA-256: ${hash('sha256')}\n`);
    expect(text).toContain(`\nSHA-384: ${hash('sha384')}\n`);
    expect(text).toContain(`\nSHA-512: ${hash('sha512')}\n`);
    expect(text).toContain(`: ${hash('sha1')}\n`);
    expect(text).toContain(`\nCRC32 (checksum, NOT a hash): ${crc32(data).toString(16).padStart(8, '0')}\n`);
  }
});

function hexDump(data: Buffer, offset: number, length: number) {
  const slice = data.subarray(offset, offset + length);
  const lines: string[] = [];
  for (let i = 0; i < slice.length; i += 16) {
    const chunk = [...slice.subarray(i, i + 16)];
    const cells = chunk.map(x => x.toString(16).padStart(2, '0'));
    lines.push(`${(offset + i).toString(16).padStart(8, '0')}  ${(cells.slice(0, 8).join(' ') + '  ' + cells.slice(8).join(' ')).padEnd(48)}  |${chunk.map(x => (x >= 32 && x < 127 ? String.fromCharCode(x) : '.')).join('')}|`);
  }
  return lines.join('\n') + '\n';
}

test('hex-view: default page, a later page, the last partial page and the end of the file', async ({ page }) => {
  const data = bytesOf('random-300k.bin');
  await open(page, 'dev/hex-view', g('random-300k.bin'));
  // The page shows the values the tool will really use.
  await expect(page.getByLabel('Offset (bytes)')).toHaveValue('0');
  await expect(page.getByLabel('Length (bytes)')).toHaveValue('65536');
  await run(page);
  let text = (await download(page)).bytes.toString('utf8');
  expect(text).toBe(`Hex view of random-300k.bin: bytes 0 to 65535 of 300000 (offsets in hexadecimal). For the next page, set the offset to 65536.\n\n${hexDump(data, 0, 65536)}`);

  await open(page, 'dev/hex-view', g('random-300k.bin'));
  await page.getByLabel('Offset (bytes)').fill('65536');
  await page.getByLabel('Length (bytes)').fill('2048');
  await run(page);
  text = (await download(page)).bytes.toString('utf8');
  expect(text).toBe(`Hex view of random-300k.bin: bytes 65536 to 67583 of 300000 (offsets in hexadecimal). For the next page, set the offset to 67584.\n\n${hexDump(data, 65536, 2048)}`);

  await open(page, 'dev/hex-view', g('random-300k.bin'));
  await page.getByLabel('Offset (bytes)').fill('299990');
  await page.getByLabel('Length (bytes)').fill('262144');
  await run(page);
  text = (await download(page)).bytes.toString('utf8');
  expect(text).toBe(`Hex view of random-300k.bin: bytes 299990 to 299999 of 300000 (offsets in hexadecimal). This is the end of the file.\n\n${hexDump(data, 299990, 10)}`);

  // The format is the one `hexdump -C` prints.
  await open(page, 'dev/hex-view', g('all-bytes.bin'));
  await run(page);
  text = (await download(page)).bytes.toString('utf8');
  const reference = execFileSync('hexdump', ['-Cv', g('all-bytes.bin')]).toString('utf8').split('\n').slice(0, 16).join('\n') + '\n';
  expect(text.split('\n').slice(2).join('\n')).toBe(reference);

  await open(page, 'dev/hex-view', g('all-bytes.bin'));
  await page.getByLabel('Offset (bytes)').fill('256');
  await expect(runButton(page)).toBeDisabled();
  await expect(page.locator('.option-problem')).toHaveText('The offset is past the end of this file. It has 256 bytes, so the largest offset is 255.');
  await page.getByLabel('Offset (bytes)').fill('255');
  await run(page);
  expect((await download(page)).bytes.toString('utf8')).toContain('\n000000ff  ff                                                |.|\n');
});

test('base64-tool: binary data survives encode and decode, byte for byte', async ({ page }) => {
  const data = bytesOf('random-300k.bin');
  await open(page, 'dev/base64', g('random-300k.bin'));
  await expect(page.getByLabel('Mode')).toHaveValue('encode');
  await run(page);
  const encoded = await download(page);
  expect(encoded.name).toBe('random-300k.bin.b64.txt');
  const text = encoded.bytes.toString('utf8');
  expect(text.replace(/\n/g, '')).toBe(data.toString('base64'));
  expect(text.split('\n').slice(0, -2).every(line => line.length === 76)).toBe(true);

  await open(page, 'dev/base64', { name: encoded.name, mimeType: 'text/plain', buffer: encoded.bytes });
  await page.getByLabel('Mode').selectOption('decode');
  await run(page);
  const decoded = await download(page);
  expect(decoded.name).toBe('random-300k.bin');
  expect(decoded.bytes.equals(data)).toBe(true);

  // A PNG comes back as a PNG, even when the base64 file name says nothing about it.
  const png = readFileSync(g('sig/image.png'));
  await open(page, 'dev/base64', { name: 'pasted.txt', mimeType: 'text/plain', buffer: Buffer.from(png.toString('base64')) });
  await page.getByLabel('Mode').selectOption('decode');
  await run(page);
  const image = await download(page);
  expect(image.name).toBe('pasted-decoded.png');
  expect(image.bytes.equals(png)).toBe(true);
  await expect(page.locator('img.result-preview')).toBeVisible();
});

test('base64-tool: decodes wrapped, URL-safe and data: input, and rejects what is not base64', async ({ page }) => {
  const decode = async (file: string) => { await open(page, 'dev/base64', g(file)); await page.getByLabel('Mode').selectOption('decode'); };
  await decode('random-300k.b64');
  await run(page);
  expect((await download(page)).bytes.equals(bytesOf('random-300k.bin'))).toBe(true);
  await decode('urlsafe.b64.txt');
  await run(page);
  let out = await download(page);
  expect(out.name).toBe('urlsafe-decoded.bin');
  expect(out.bytes.equals(Buffer.from(bytesOf('urlsafe.b64.txt').toString('utf8'), 'base64url'))).toBe(true);
  expect(out.bytes.length).toBe(3001);
  await decode('datauri.txt');
  await run(page);
  out = await download(page);
  expect(out.bytes.equals(Buffer.from(bytesOf('datauri.txt').toString('utf8').split(',')[1], 'base64'))).toBe(true);
  expect(out.bytes.length).toBe(64);
  await decode('bad.b64');
  await runExpectingError(page, 'This is not valid base64. It contains the character "*"');
  await open(page, 'dev/base64', { name: 'short.b64', mimeType: 'text/plain', buffer: Buffer.from('QUJDR') });
  await page.getByLabel('Mode').selectOption('decode');
  await runExpectingError(page, 'Its length or its "=" padding is wrong');
});

test('mime-inspect: real files of many formats are recognised, and wrong extensions are flagged', async ({ page }) => {
  const cases: [string, RegExp, boolean | null][] = [
    ['image.png', /^PNG image$/, true], ['image.jpg', /^JPEG image$/, true], ['image.webp', /^WebP image$/, true], ['anim.gif', /^GIF image$/, true], ['image.bmp', /^BMP image$/, true],
    ['tone.mp3', /^MP3 audio$/, true], ['tone.wav', /^WAV audio$/, true], ['tone.ogg', /^Ogg/, true], ['tone.flac', /^FLAC audio$/, true],
    ['clip.mp4', /^MP4 video/, true], ['clip.webm', /^WebM video$/, true],
    ['letter.docx', /^Word document \(DOCX\)$/, true], ['book.xlsx', /^Excel workbook \(XLSX\)$/, true], ['plain.zip', /^ZIP archive$/, true],
    ['bundle.tar', /^TAR archive$/, true], ['bundle.tgz', /^GZIP compressed file$/, true], ['packed.7z', /^7z archive$/, true],
    ['vector.svg', /^SVG image/, true], ['data.json', /^JSON text$/, true], ['page.html', /^HTML page$/, true], ['notes.txt', /^Plain text$/, true], ['db.sqlite', /^SQLite database$/, true],
    ['README', /^Plain text$/, null],
    ['photo-really-png.jpg', /^PNG image$/, false], ['invoice-really-pdf.txt', /^PDF document$/, false],
  ];
  for (const [file, label, matches] of cases) {
    await open(page, 'dev/inspect-file', g('sig/' + file));
    await run(page);
    const report = JSON.parse((await download(page)).bytes.toString('utf8'));
    expect(report.detected[0].label, file).toMatch(label);
    expect(report.extensionMatches, file).toBe(matches);
    expect(report.verdict, file).toMatch(matches === true ? /^MATCH: / : matches === false ? /^MISMATCH: / : /^NO EXTENSION: /);
    expect(report.size).toBe(readFileSync(g('sig/' + file)).length);
    expect(report.firstBytesHex).toBe([...readFileSync(g('sig/' + file)).subarray(0, 16)].map(b => b.toString(16).padStart(2, '0')).join(' '));
  }
  await open(page, 'dev/inspect-file', g('sig/photo-really-png.jpg'));
  await run(page);
  let report = JSON.parse((await download(page)).bytes.toString('utf8'));
  expect(report.verdict).toBe('MISMATCH: the name ends in .jpg, but the content is PNG image. The usual extension for that is .png.');
  await open(page, 'dev/inspect-file', g('sig/mystery.dat'));
  await run(page);
  report = JSON.parse((await download(page)).bytes.toString('utf8'));
  expect(report.detected).toEqual([]);
  expect(report.verdict).toMatch(/^UNKNOWN: /);
});

test('mime-inspect: a real PDF matches, and files named .pdf that are not PDFs are flagged', async ({ page }) => {
  // The page's own PDF preview logs PDF.js warnings (and an error for a file that is not a PDF). That preview is outside this slice and is reported, so the console check is off here.
  checkConsole = false;
  await open(page, 'dev/inspect-file', g('sig/doc.pdf'));
  await run(page);
  expect(JSON.parse((await download(page)).bytes.toString('utf8'))).toMatchObject({ detected: [{ label: 'PDF document', mimeType: 'application/pdf' }], extensionMatches: true });
  for (const [file, label] of [['report-really-docx.pdf', 'Word document (DOCX)'], ['setup-really-exe.pdf', 'Windows program (EXE or DLL)']]) {
    await open(page, 'dev/inspect-file', g('sig/' + file));
    await run(page);
    const report = JSON.parse((await download(page)).bytes.toString('utf8'));
    expect(report.detected[0].label).toBe(label);
    expect(report.extensionMatches).toBe(false);
    expect(report.verdict).toMatch(/^MISMATCH: the name ends in \.pdf, but the content is /);
  }
});

test('developer tools accept any file, and refuse an empty one with a message', async ({ page }) => {
  for (const slug of ['dev/hash', 'dev/hex-view', 'dev/base64', 'dev/inspect-file']) {
    await page.goto('/' + slug);
    // No extension filter in the file dialog: files without an extension must be selectable.
    expect(await page.getByLabel('Select files', { exact: true }).getAttribute('accept')).toBeNull();
    await page.getByLabel('Select files', { exact: true }).setInputFiles({ name: 'empty.bin', mimeType: 'application/octet-stream', buffer: Buffer.alloc(0) });
    await expect(page.getByRole('alert')).toContainText('An empty file cannot be processed.');
    await expect(runButton(page)).toBeDisabled();
    await page.getByRole('button', { name: 'Clear files' }).click();
    await expect(page.getByRole('heading', { name: 'Drop your file here' })).toBeVisible();
  }
  expect(await (await page.goto('/document/extract-text'), page.getByLabel('Select files', { exact: true }).getAttribute('accept'))).toBe('.docx');
});

test('settings and results fit a phone screen', async ({ page }) => {
  for (const [slug, file] of [['text/filter-csv', 'data.csv'], ['document/sheet-to-csv', 'rich.xlsx'], ['dev/hex-view', 'all-bytes.bin'], ['dev/base64', 'all-bytes.bin'], ['archive/extract', 'tree.zip'], ['document/metadata', 'rich.docx']]) {
    await open(page, slug, g(file));
    await noSidewaysScroll(page);
    await run(page);
    await noSidewaysScroll(page);
  }
});
