import { test, expect, type Page } from '@playwright/test';

// A site update must not throw away the offline packs and models a person has downloaded.
// Each test plants the caches of an "earlier version", lets the service worker install afresh, and checks what it kept.

const KEPT = '/engines/qpdf/qpdf-core.wasm';
const CHANGED = '/engines/qpdf/qpdf-core.mjs';
const GONE = '/engines/removed-in-this-version.bin';

async function update(page: Page, withManifest: boolean) {
  await page.goto('/');
  const planted = await page.evaluate(async ({ KEPT, CHANGED, GONE, withManifest }) => {
    await navigator.serviceWorker.ready;
    const pack = await (await fetch('/offline-pack.json', { cache: 'no-store' })).json();
    const real = await (await fetch(KEPT, { cache: 'no-store' })).arrayBuffer();
    // Unregistering takes effect when this page goes away, so the reload below installs the service worker from scratch.
    for (const registration of await navigator.serviceWorker.getRegistrations()) await registration.unregister();
    for (const key of await caches.keys()) await caches.delete(key);
    const runtime = await caches.open('ohmyfiles-runtime-earlier');
    await runtime.put(KEPT, new Response(real, { headers: { 'Content-Type': 'application/wasm', 'X-Carried': 'yes' } }));
    await runtime.put(CHANGED, new Response('an older engine build', { headers: { 'Content-Type': 'text/javascript' } }));
    await runtime.put(GONE, new Response('no longer shipped'));
    if (withManifest) {
      const files = { [KEPT]: pack.files[KEPT], [CHANGED]: [21, '0000000000000000'], [GONE]: [17, '1111111111111111'] };
      await (await caches.open('ohmyfiles-shell-earlier')).put('/offline-pack.json', new Response(JSON.stringify({ files }), { headers: { 'Content-Type': 'application/json' } }));
    }
    return { cacheName: pack.cacheName as string, realBytes: real.byteLength };
  }, { KEPT, CHANGED, GONE, withManifest });
  await page.goto('about:blank');
  await page.goto('/');
  // Activation is finished once the earlier caches are gone.
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).sort()), { timeout: 30_000 })
    .toEqual([planted.cacheName, planted.cacheName.replace('runtime', 'shell')].sort());
  return page.evaluate(async ({ KEPT, CHANGED, GONE, planted }) => {
    const kept = await (await caches.open(planted.cacheName)).match(KEPT);
    return {
      carried: kept?.headers.get('X-Carried') ?? null,
      keptBytes: kept ? (await kept.arrayBuffer()).byteLength : 0,
      realBytes: planted.realBytes,
      changed: !!(await caches.match(CHANGED)),
      gone: !!(await caches.match(GONE)),
    };
  }, { KEPT, CHANGED, GONE, planted });
}

for (const withManifest of [true, false]) {
  test(`an update keeps downloaded files that did not change (${withManifest ? 'hashes from the earlier version' : 'earlier version without hashes'})`, async ({ page }) => {
    const result = await update(page, withManifest);
    expect(result.carried).toBe('yes');
    expect(result.keptBytes).toBe(result.realBytes);
    expect(result.changed).toBe(false);
    expect(result.gone).toBe(false);
  });
}

test('the manifest lists a size and content hash for every file', async ({ page }) => {
  await page.goto('/');
  const pack = await page.evaluate(async () => (await fetch('/offline-pack.json', { cache: 'no-store' })).json());
  for (const asset of pack.assets as string[]) {
    if (asset === '/offline-pack.json') continue;
    expect(pack.files[asset], asset).toEqual([expect.any(Number), expect.stringMatching(/^[0-9a-f]{16}$/)]);
  }
});
