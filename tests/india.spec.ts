import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';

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
const jpegSize = async (page: Page) => page.locator('.result-preview').evaluate((el: HTMLImageElement) => ({ width: el.naturalWidth, height: el.naturalHeight }));

test('form photo preset gives exact pixels inside the KB range', async ({ page }) => {
  await page.goto('/image/form-photo');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('私密-image.png'));
  await expect(page.getByLabel('Output format')).toHaveCount(0);
  await run(page, 'Photo and Signature for Forms');
  expect(await jpegSize(page)).toEqual({ width: 200, height: 230 });
  const bytes = await download(page);
  expect(bytes.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
  expect(bytes.length).toBeGreaterThanOrEqual(20 * 1024);
  expect(bytes.length).toBeLessThanOrEqual(50 * 1024);
});

test('signature preset and custom limits', async ({ page }) => {
  await page.goto('/image/form-photo');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('私密-image.png'));
  await page.getByLabel('Form preset').selectOption('bank-signature');
  await run(page, 'Photo and Signature for Forms');
  expect(await jpegSize(page)).toEqual({ width: 140, height: 60 });
  const bytes = await download(page);
  expect(bytes.length).toBeGreaterThanOrEqual(10 * 1024);
  expect(bytes.length).toBeLessThanOrEqual(20 * 1024);
  // An impossible target explains what to change instead of producing a bad file.
  await page.getByRole('button', { name: 'Process another' }).click();
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('私密-image.png'));
  await page.getByLabel('Width (px)').fill('1920');
  await page.getByLabel('Height (px)').fill('1080');
  await page.getByLabel('Minimum size (KB)').fill('0');
  await page.getByLabel('Maximum size (KB)').fill('1');
  await expect(page.getByLabel('Form preset')).toHaveValue('custom');
  await page.getByRole('button', { name: 'Photo and Signature for Forms', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Use smaller dimensions');
});

test('Aadhaar PDF unlocks from name and birth year', async ({ page }, info) => {
  await page.goto('/pdf/protect');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('one.pdf'));
  await page.getByLabel('Password', { exact: true }).fill('SURE1990');
  await page.getByLabel('Confirm password').fill('SURE1990');
  await run(page, 'Protect PDF');
  const locked = info.outputPath('EAadhaar_locked.pdf');
  await (await import('node:fs/promises')).writeFile(locked, await download(page));

  await page.goto('/pdf/unlock-aadhaar');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(locked);
  await page.getByLabel('Name as printed on your Aadhaar').fill('Suresh Kumar');
  await page.getByLabel('Year of birth').fill('1989');
  await page.getByRole('button', { name: 'Unlock Aadhaar PDF', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('did not open the PDF');

  await page.getByLabel('Year of birth').fill('1990');
  await expect(page.getByText('SURE1990', { exact: true })).toBeVisible();
  await run(page, 'Unlock Aadhaar PDF');
  const unlocked = await PDFDocument.load(await download(page));
  expect(unlocked.getPageCount()).toBeGreaterThan(0);
});
