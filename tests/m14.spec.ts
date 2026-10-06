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
const pngSize = (bytes: Buffer) => ({
  png: bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71,
  width: bytes.readUInt32BE(16),
  height: bytes.readUInt32BE(20),
});
test('ai upscale doubles PNG dimensions with no uploads', async ({ page }) => {
  const requests: { method: string; url: string; body: string | null }[] = [];
  page.on('request', r => requests.push({ method: r.method(), url: r.url(), body: r.postData() }));
  await page.goto('/ai/upscale');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('ai-src.png'));
  await result(page, 'Upscale Image');
  const { png, width, height } = pngSize(await downloaded(page));
  expect(png).toBe(true);
  expect(width).toBe(64);
  expect(height).toBe(64);
  expect(requests.every(r => r.method === 'GET' && r.body === null)).toBe(true);
});
test('ai object remove fills masked area and reopens', async ({ page }) => {
  await page.goto('/ai/object-remove');
  await page.getByLabel('Select files', { exact: true }).setInputFiles([fixture('ai-src.png'), fixture('ai-mask.png')]);
  await expect(page.getByText('Paint what to remove.')).toBeVisible();
  await result(page, 'Remove Object');
  const { png, width, height } = pngSize(await downloaded(page));
  expect(png).toBe(true);
  expect(width).toBe(32);
  expect(height).toBe(32);
});
test('ai document search, summarize and classify stay local', async ({ page }) => {
  await page.goto('/ai/doc-search');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('ai-doc.txt'));
  await page.getByLabel('Search term').fill('invoice');
  await result(page, 'Search Documents');
  const report = JSON.parse((await downloaded(page)).toString('utf8'));
  expect(report.query).toBe('invoice');
  expect(report.matchCount).toBeGreaterThan(0);
  await page.goto('/ai/doc-summarize');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('ai-doc.txt'));
  await result(page, 'Summarize Document');
  const summary = (await downloaded(page)).toString('utf8');
  expect(summary).toMatch(/invoice/i);
  expect(summary).toContain('source:');
  await page.goto('/ai/doc-classify');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('ai-doc.txt'));
  await result(page, 'Classify Document');
  const classification = JSON.parse((await downloaded(page)).toString('utf8'));
  expect(classification.labels[0].label).toBe('invoice');
  expect(classification.labels[0].matchedTerms.length).toBeGreaterThan(0);
});
test('model manager lists explicit downloads with no auto-fetch', async ({ page }) => {
  const models: string[] = [];
  page.on('request', r => { if (r.url().includes('/engines/')) models.push(r.url()); });
  await page.goto('/models');
  await expect(page.getByRole('heading', { name: 'Model manager.' })).toBeVisible();
  await expect(page.getByText('whisper-transcribe')).toBeVisible();
  await expect(page.getByText('imgly-background')).toBeVisible();
  expect(await page.getByRole('button', { name: 'Download', exact: true }).count()).toBeGreaterThan(0);
  expect(models.filter(u => u.includes('onnx') || u.includes('traineddata')).length).toBe(0);
});
test('ai tools work after disconnect (core cached)', async ({ page, context }) => {
  await page.goto('/ai/doc-search');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const pack = await (await fetch('/offline-pack.json')).json();
    const cache = await caches.open(pack.cacheName);
    await cache.addAll(pack.groups.core.assets);
  });
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('ai-doc.txt'));
  await page.getByLabel('Search term').fill('invoice');
  await result(page, 'Search Documents');
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible();
  await context.setOffline(false);
});
