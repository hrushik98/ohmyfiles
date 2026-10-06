import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
test.beforeEach(async ({ context }) => {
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
});
const fixture = (name: string) => path.resolve('tests/fixtures', name);
async function result(page: import('@playwright/test').Page, button: string) {
  await page.getByRole('button', { name: button, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible({ timeout: 90000 });
}
async function downloaded(page: import('@playwright/test').Page) {
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download', exact: true }).first().click();
  return readFile((await (await event).path())!);
}
test('document extract-text reopens with no uploads', async ({ page }) => {
  const requests: { method: string; url: string; body: string | null }[] = [];
  page.on('request', r => requests.push({ method: r.method(), url: r.url(), body: r.postData() }));
  await page.goto('/document/extract-text');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('sample.docx'));
  await result(page, 'Extract Word Text');
  const bytes = await downloaded(page);
  const text = bytes.toString('utf8');
  expect(text).toContain('Private Fixture Title');
  expect(text).toContain('Hello world');
  expect(requests.every(r => r.method === 'GET' && r.body === null)).toBe(true);
});
test('sheet to csv preserves text and blocks formula injection', async ({ page }) => {
  await page.goto('/document/sheet-to-csv');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('sample.xlsx'));
  await result(page, 'Sheet to CSV');
  const text = (await downloaded(page)).toString('utf8');
  expect(text).toContain('00123');
  expect(text).toContain("'=2+2");
  expect(text).not.toMatch(/(^|,)={1}2\+2/);
});
test('archive inspect lists and traversal extract is refused', async ({ page }) => {
  await page.goto('/archive/inspect');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('sample.zip'));
  await result(page, 'Inspect Archive');
  const report = JSON.parse((await downloaded(page)).toString('utf8'));
  expect(report.entryCount).toBe(2);
  expect(report.entries.some((e: { name: string }) => e.name.includes('hello.txt'))).toBe(true);
  await page.goto('/archive/extract');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('evil.zip'));
  await page.getByRole('button', { name: 'Extract Archive Safely', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('UNSAFE_PATH');
});
test('text search and csv filter preserve values', async ({ page }) => {
  await page.goto('/text/search');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('sample.txt'));
  await page.getByLabel('Search term').fill('ERROR');
  await result(page, 'Search Large Text');
  expect((await downloaded(page)).toString('utf8')).toContain('L2:');
  await page.goto('/text/filter-csv');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('sample.csv'));
  await page.getByLabel('Filter text (blank = all rows)').fill('alice');
  await result(page, 'Filter Spreadsheet Data');
  const out = (await downloaded(page)).toString('utf8');
  expect(out).toContain('00123');
  expect(out).toContain('"hello, world"');
});
test('dev hash and signature inspection run locally', async ({ page }) => {
  await page.goto('/dev/hash');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('sample.txt'));
  await result(page, 'Hash Files');
  const hashes = (await downloaded(page)).toString('utf8');
  expect(hashes).toContain('SHA-256:');
  expect(hashes).toContain('CRC32');
  await page.goto('/dev/inspect-file');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('sample.zip'));
  await result(page, 'Inspect File Signature');
  const report = JSON.parse((await downloaded(page)).toString('utf8'));
  expect(report.detected[0].label).toMatch(/ZIP/);
});
test('document tool works after disconnect (core cached)', async ({ page, context }) => {
  await page.goto('/document/extract-text');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const pack = await (await fetch('/offline-pack.json')).json();
    const cache = await caches.open(pack.cacheName);
    await cache.addAll(pack.groups.core.assets);
  });
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('sample.docx'));
  await result(page, 'Extract Word Text');
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible();
  await context.setOffline(false);
});
