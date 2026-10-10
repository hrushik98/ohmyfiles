import { test, expect } from '@playwright/test';
import path from 'node:path';

test.skip(!process.env.JEV_API_KEY, 'JEV_API_KEY is required for the live Jev end-to-end test.');

test('Jev maps a natural-language request to a local tool and the tool processes a file locally', async ({ page }) => {
  const requests: { url: string; method: string; body: string | null }[] = [];
  page.on('request', request => requests.push({ url: request.url(), method: request.method(), body: request.postData() }));

  await page.goto('/');
  await page.getByRole('textbox', { name: 'Describe what you want to do with a file' }).fill('Convert this PDF into JPG images');
  await page.getByRole('button', { name: 'Find a tool' }).click();
  await expect(page.getByText('Suggested tool')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('link', { name: 'Review tool' })).toHaveAttribute('href', '/pdf/pdf-to-jpg');
  const jevRequest = requests.find(request => request.url.endsWith('/api/jev/route'));
  expect(jevRequest?.method).toBe('POST');
  expect(jevRequest?.body).toBe(JSON.stringify({ command: 'Convert this PDF into JPG images' }));

  await page.getByRole('link', { name: 'Review tool' }).click();
  await expect(page.getByRole('heading', { name: 'PDF to JPG.' })).toBeVisible();
  await page.getByLabel('Select files', { exact: true }).setInputFiles(path.resolve('tests/fixtures/one.pdf'));
  await page.getByRole('button', { name: 'PDF to JPG', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible({ timeout: 90_000 });
  expect(requests.filter(request => request.method === 'POST').map(request => new URL(request.url).pathname)).toEqual(['/api/jev/route']);
  expect(JSON.stringify(requests)).not.toMatch(/one\.pdf|PRIVATE_FIXTURE|apikey_/i);
});
