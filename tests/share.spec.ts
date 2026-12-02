import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

test('files shared to the installed app open the tool picker', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
  });
  const pdf = (await readFile(path.resolve('tests/fixtures/one.pdf'))).toString('base64');
  // Same request Android sends for a share: a multipart POST to the manifest's share_target action.
  const landed = await page.evaluate(async base64 => {
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    const form = new FormData();
    form.append('title', 'Shared from Files');
    form.append('files', new File([bytes], 'shared.pdf', { type: 'application/pdf' }));
    const response = await fetch('/share-target', { method: 'POST', body: form });
    return new URL(response.url).pathname + new URL(response.url).search;
  }, pdf);
  expect(landed).toBe('/?handoff=1');
  await page.goto('/?handoff=1');
  const dialog = page.getByRole('dialog', { name: 'What should we do with it?' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('shared.pdf');
  await expect(page).toHaveURL(/\/$/);
  await dialog.getByRole('button', { name: /^Compress PDF(?! to Size)/ }).click();
  await expect(page).toHaveURL(/\/pdf\/compress$/);
  await expect(page.locator('.selected-file strong')).toHaveText('shared.pdf');
});

test('a share without a service worker goes home instead of failing', async ({ request }) => {
  const response = await request.post('/share-target', { multipart: { title: 'x' }, maxRedirects: 0 });
  expect(response.status()).toBe(303);
  expect(response.headers().location).toBe('/');
});

test('the manifest declares the share target', async ({ request }) => {
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest.share_target).toMatchObject({ action: '/share-target', method: 'POST', enctype: 'multipart/form-data' });
  expect(manifest.share_target.params.files[0].accept).toContain('application/pdf');
});
