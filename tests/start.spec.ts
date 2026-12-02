import { test, expect } from '@playwright/test';
import path from 'node:path';

const fixture = (name: string) => path.resolve('tests/fixtures', name);

test('home drop suggests tools and hands the file to the chosen tool', async ({ page }) => {
  const requests: { method: string; url: string }[] = [];
  page.on('request', r => requests.push({ method: r.method(), url: r.url() }));
  await page.goto('/');
  await page.getByLabel('Choose files to start').setInputFiles(fixture('one.pdf'));
  const dialog = page.getByRole('dialog', { name: 'What should we do with it?' });
  await expect(dialog).toBeVisible();
  // A single file should not lead with a tool that needs several files.
  await expect(dialog.locator('.picker-tool strong').first()).not.toHaveText('Merge PDF');
  await dialog.getByRole('button', { name: /^Compress PDF(?! to Size)/ }).click();
  await expect(page).toHaveURL(/\/pdf\/compress$/);
  await expect(page.locator('.selected-file strong')).toHaveText('one.pdf');
  expect(requests.every(r => r.method === 'GET')).toBe(true);
});

test('unknown file types only offer generic inspectors and Escape closes the picker', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Choose files to start').setInputFiles({ name: 'notes.xyz', mimeType: 'application/octet-stream', buffer: Buffer.from('hello') });
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('.picker-tool strong')).toHaveText(['Hash Files', 'Hex Inspector', 'Base64 Encode and Decode', 'Inspect File Signature']);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('a result continues into the next tool without re-selecting it', async ({ page }) => {
  await page.goto('/pdf/merge');
  await page.getByLabel('Select files', { exact: true }).setInputFiles([fixture('one.pdf'), fixture('two.pdf')]);
  await page.getByRole('button', { name: 'Merge PDF', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible({ timeout: 60_000 });
  const next = page.locator('.continue-chip', { hasText: 'Split PDF' });
  await expect(next).toBeVisible();
  await next.click();
  await expect(page).toHaveURL(/\/pdf\/split$/);
  await expect(page.locator('.selected-file strong')).toHaveText('one-merged.pdf');
});
