import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const base = 'https://ohmyfiles-5vehun4c6a-el.a.run.app';
const output = new URL('./capture/mobile/', import.meta.url);
await mkdir(output, { recursive: true });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 430, height: 932 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
const page = await context.newPage();

async function capture(name, route) {
  const response = await page.goto(`${base}${route}`, {
    waitUntil: 'networkidle',
    timeout: 60000,
  });
  if (!response?.ok()) throw new Error(`${route} returned HTTP ${response?.status()}`);

  const dismiss = page.getByRole('button', { name: 'Not now', exact: true });
  if (await dismiss.count()) await dismiss.click();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: new URL(`${name}.png`, output).pathname });
  console.log(`${name}: HTTP ${response.status()} · ${await page.title()}`);
}

await capture('home', '/');
await capture('pdf-merge', '/pdf/merge');
await capture('image-resize', '/image/resize');
await capture('video-compress', '/video/compress');
await capture('audio-trim', '/audio/trim');

await page.goto(base, { waitUntil: 'networkidle', timeout: 60000 });
await page.evaluate(() => {
  const heading = [...document.querySelectorAll('h2')].find((node) =>
    node.textContent.toLowerCase().includes('no business in the cloud'),
  );
  if (heading) {
    heading.scrollIntoView({ block: 'start' });
    window.scrollBy(0, -190);
  }
  window.scrollBy(0, 380);
});
await page.waitForFunction(() => window.scrollY > 0);
await page.waitForTimeout(300);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: new URL('privacy-proof.png', output).pathname });
console.log('privacy-proof: captured the live home-page privacy section');

await browser.close();
