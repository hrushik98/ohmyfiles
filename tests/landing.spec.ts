import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const fixture = (name: string) => path.resolve('tests/fixtures', name);
async function download(page: Page) {
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download', exact: true }).first().click();
  return readFile((await (await event).path())!);
}
async function run(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible({ timeout: 60_000 });
}
const previewSize = (page: Page) => page.locator('.result-preview').evaluate((el: HTMLImageElement) => ({ width: el.naturalWidth, height: el.naturalHeight }));

test('IBPS photo page opens the form tool with the bank preset', async ({ page }) => {
  await page.goto('/image/ibps-photo');
  await expect(page).toHaveTitle('IBPS Photo Resizer (200×230 px, 20-50 KB) - Private & Offline | OhMyFiles');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('IBPS Photo Resizer');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('scan.jpg'));
  await expect(page.getByLabel('Form preset')).toHaveValue('bank-photo');
  await run(page, 'Photo and Signature for Forms');
  expect(await previewSize(page)).toEqual({ width: 200, height: 230 });
  const bytes = await download(page);
  expect(bytes.length).toBeGreaterThanOrEqual(20 * 1024);
  expect(bytes.length).toBeLessThanOrEqual(50 * 1024);
  await expect(page.getByRole('link', { name: 'IBPS signature', exact: true })).toBeVisible();
});

test('photo under 20 KB scales a large photo down instead of failing', async ({ page }) => {
  await page.goto('/image/photo-under-20kb');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('scan.jpg'));
  await expect(page.getByLabel('Maximum size (KB)')).toHaveValue('20');
  await run(page, 'Photo and Signature for Forms');
  const { width, height } = await previewSize(page);
  expect(width).toBeLessThan(1240);
  expect(Math.abs(width / height - 1240 / 1754)).toBeLessThan(0.01);
  const bytes = await download(page);
  expect(bytes.length).toBeLessThanOrEqual(20 * 1024);
});

test('PDF size pages preset the target and link to each other', async ({ page }) => {
  await page.goto('/pdf/compress-to-size');
  await page.getByRole('link', { name: 'Under 500 KB', exact: true }).click();
  await expect(page).toHaveURL(/\/pdf\/compress-to-500kb$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Compress PDF to 500 KB');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('scan.pdf'));
  await expect(page.getByLabel('Target size (KB)')).toHaveValue('500');
  await expect(page.getByRole('button', { name: '500 KB', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await run(page, 'Compress PDF to Size');
  expect((await download(page)).length).toBeLessThanOrEqual(500 * 1024);
  await page.getByRole('link', { name: 'Any size', exact: true }).click();
  await expect(page).toHaveURL(/\/pdf\/compress-to-size$/);
});

test('preset pages are prerendered and listed in the sitemap', async ({ request }) => {
  const html = await (await request.get('/image/ssc-signature')).text();
  expect(html).toContain('<title>SSC Signature Resizer (10-20 KB) - Private &amp; Offline | OhMyFiles</title>');
  expect(html).toContain('<link rel="canonical" href="https://ohmyfiles.com/image/ssc-signature"/>');
  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap).toContain('https://ohmyfiles.com/pdf/compress-to-200kb');
  expect(sitemap).toContain('https://ohmyfiles.com/image/ibps-declaration');
});
