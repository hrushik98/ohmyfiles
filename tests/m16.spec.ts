import { test, expect } from '@playwright/test';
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

test('truncated PDF rejected', async ({ page }) => {
  await page.goto('/pdf/merge');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('corrupted.pdf'));
  await expect(page.getByRole('alert')).toContainText('UNSUPPORTED_FORMAT');
});

test('evil.zip traversal refused', async ({ page }) => {
  await page.goto('/archive/extract');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('evil.zip'));
  await page.getByRole('button', { name: 'Extract Archive Safely', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('UNSAFE_PATH');
});

test('oversized dimensions rejected', async ({ page }) => {
  await page.goto('/image/resize');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('私密-image.png'));
  await page.getByLabel('Width (px)').first().fill('20000');
  await page.getByRole('button', { name: 'Resize Image', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('16,384');
});

test('malformed archive fails safely and workspace stays usable', async ({ page }) => {
  const requests: { method: string; url: string; body: string | null }[] = [];
  page.on('request', r => requests.push({ method: r.method(), url: r.url(), body: r.postData() }));
  await page.goto('/archive/extract');
  // Valid zip magic (passes intake signature check) but corrupt body (fails in worker).
  await page.getByLabel('Select files', { exact: true }).setInputFiles({
    name: 'broken.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05]),
  });
  await page.getByRole('button', { name: 'Extract Archive Safely', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('button', { name: 'Clear files' }).click();
  await expect(page.getByRole('heading', { name: 'Drop your file here' })).toBeVisible();
  expect(requests.every(r => r.method === 'GET' && r.body === null)).toBe(true);
});

test('worker crash returns to safe state', async ({ page }) => {
  await page.goto('/pdf/pdf-to-jpg');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('two.pdf'));
  await page.getByRole('button', { name: 'PDF to JPG', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel processing' }).click();
  await expect(page.locator('.state-label')).toHaveText('cancelled');
  await page.getByRole('button', { name: 'Clear files' }).click();
  await expect(page.getByRole('heading', { name: 'Drop your PDFs here' })).toBeVisible();
  // Workspace is usable again: a fresh valid job can start with no uploads.
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('one.pdf'));
  await result(page, 'PDF to JPG');
});
