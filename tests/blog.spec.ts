import { expect, test } from '@playwright/test';
import { readdir, readFile } from 'node:fs/promises';

// The blog is built from content/blog/*.md. These tests take whichever articles exist, so they keep working as articles are added.
const slugs = (await readdir('content/blog')).filter(name => name.endsWith('.md')).map(name => name.slice(0, -3)).sort();
const settings = async (slug: string) => JSON.parse(/^---\n([\s\S]*?)\n---\n/.exec(await readFile(`content/blog/${slug}.md`, 'utf8'))![1]) as { title: string; description: string; date: string; tools: string[]; faqs: [string, string][] };

test.beforeEach(async ({ page }) => {
  const problems: string[] = [];
  page.on('console', message => { if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text()); });
  page.on('pageerror', error => problems.push(error.message));
  (page as unknown as { problems: string[] }).problems = problems;
});
test.afterEach(async ({ page }) => { expect((page as unknown as { problems: string[] }).problems).toEqual([]); });

test('there are articles to publish', () => { expect(slugs.length).toBeGreaterThan(0); });

test('the blog list shows every article, filters by topic and is linked from the menu and footer', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Blog', exact: true }).click();
  await expect(page).toHaveURL(/\/blog$/);
  await expect(page).toHaveTitle('Blog | OhMyFiles');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Blog.');
  await expect(page.locator('.post-card')).toHaveCount(slugs.length);
  for (const slug of slugs) await expect(page.locator(`.post-card[href="/blog/${slug}"] h2`)).toHaveText((await settings(slug)).title);
  const filters = page.getByRole('group', { name: 'Filter articles by topic' }).getByRole('button');
  if (await filters.count()) {
    await filters.nth(1).click();
    await expect(filters.nth(1)).toHaveAttribute('aria-pressed', 'true');
    const shown = await page.locator('.post-card').count();
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThanOrEqual(slugs.length);
    await filters.first().click();
    await expect(page.locator('.post-card')).toHaveCount(slugs.length);
  }
  await page.getByText('More', { exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Blog', exact: true })).toBeVisible();
});

test('every article page reads well on desktop and phone, and its links lead to real pages', async ({ page, request }) => {
  test.setTimeout(240000);
  const checked = new Set<string>();
  for (const slug of slugs) {
    const meta = await settings(slug);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/blog/' + slug);
    await expect(page).toHaveTitle(`${meta.title} | OhMyFiles`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(meta.title);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.locator('.post-body h2').first()).toBeVisible();
    await expect(page.locator('.post-tools .tool-link')).toHaveCount(meta.tools.length);
    await expect(page.locator('.post-faqs details')).toHaveCount(meta.faqs.length);
    // Section links in the contents box point at headings that exist.
    for (const href of await page.locator('.post-contents a').evaluateAll(links => links.map(link => link.getAttribute('href')!))) await expect(page.locator(`[id="${href.slice(1)}"]`), `${slug} ${href}`).toHaveCount(1);
    // Every link to this site answers 200.
    const links = await page.locator('.post a[href^="/"]').evaluateAll(nodes => [...new Set(nodes.map(node => node.getAttribute('href')!.split('#')[0]))]);
    for (const link of links) { if (checked.has(link)) continue; checked.add(link); expect((await request.get(link)).status(), `${slug} links to ${link}`).toBe(200); }
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${slug} at ${width}px`).toBe(true);
    }
  }
});

test('article pages are complete without JavaScript: content, canonical link and structured data', async ({ request }) => {
  for (const slug of slugs) {
    const meta = await settings(slug);
    const response = await request.get('/blog/' + slug);
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).toContain(`<link rel="canonical" href="https://ohmyfiles.com/blog/${slug}"/>`);
    expect(html).toContain('<meta property="og:type" content="article"/>');
    expect(html).toMatch(/<article><h1>[^<]+<\/h1>/);
    expect(html.split('<h2').length).toBeGreaterThan(4);
    const graph = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)![1])['@graph'] as Record<string, unknown>[];
    const article = graph.find(node => node['@type'] === 'BlogPosting')!;
    expect(article).toMatchObject({ headline: meta.title, description: meta.description, datePublished: meta.date, url: `https://ohmyfiles.com/blog/${slug}` });
    expect((graph.find(node => node['@type'] === 'FAQPage')!.mainEntity as unknown[]).length).toBe(meta.faqs.length);
    expect((graph.find(node => node['@type'] === 'BreadcrumbList')!.itemListElement as unknown[]).length).toBe(3);
  }
});

test('the sitemap and the feed list every article, and tool pages link to their guides', async ({ page, request }) => {
  const sitemap = await (await request.get('/sitemap.xml')).text();
  const feedResponse = await request.get('/blog/feed.xml');
  expect(feedResponse.status()).toBe(200);
  const feed = await feedResponse.text();
  expect(sitemap).toContain('<loc>https://ohmyfiles.com/blog</loc>');
  for (const slug of slugs) {
    expect(sitemap).toContain(`<loc>https://ohmyfiles.com/blog/${slug}</loc><lastmod>`);
    expect(feed).toContain(`<id>https://ohmyfiles.com/blog/${slug}</id>`);
  }
  const first = slugs[0];
  const tools = JSON.parse(await readFile('src/tools/registry.json', 'utf8')) as { id: string; slug: string }[];
  const firstTool = (await settings(first)).tools[0];
  const tool = tools.find(candidate => candidate.id === firstTool)!;
  expect(await (await request.get('/' + tool.slug)).text()).toContain(`href="/blog/`);
  await page.goto('/' + tool.slug);
  await expect(page.locator('.tool-guides a').first()).toBeVisible();
  await page.locator('.tool-guides a').first().click();
  await expect(page).toHaveURL(/\/blog\/[a-z0-9-]+$/);
  await expect(page.locator('.post-body')).toBeVisible();
});

test('an unknown article is a 404', async ({ page, request }) => {
  expect((await request.get('/blog/this-article-does-not-exist')).status()).toBe(404);
  await page.goto('/blog/this-article-does-not-exist');
  await expect(page).toHaveTitle('Page not found | OhMyFiles');
  (page as unknown as { problems: string[] }).problems.length = 0;
});
