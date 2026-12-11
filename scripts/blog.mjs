// Blog content: reads content/blog/*.md, checks each article and turns it into HTML.
// Used by the Vite plugin (so the app can show articles), by the prerender step (static pages, sitemap, feed)
// and from the command line:  node scripts/blog.mjs --check
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Marked } from 'marked';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const BLOG_DIR = path.join(ROOT, 'content/blog');
const STATIC_ROUTES = ['/', '/pdf', '/image', '/audio', '/video', '/document', '/archive', '/text', '/dev', '/ai', '/models', '/feedback', '/guide', '/privacy', '/blog'];
export const BLOG_TAGS = ['pdf', 'images', 'audio-video', 'privacy', 'forms', 'documents', 'guides'];

const escapeHtml = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slugify = text => text.toLowerCase().replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Splits "---\n{json}\n---\nbody" into the settings object and the Markdown body. */
export function splitArticle(source, file = 'article') {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(source);
  if (!match) throw new Error(`${file}: must start with a JSON block between two --- lines.`);
  let meta;
  try { meta = JSON.parse(match[1]); } catch (error) { throw new Error(`${file}: the block between the --- lines is not valid JSON (${error.message}).`); }
  return { meta, body: match[2] };
}

/** Turns the Markdown body into HTML. Headings get ids, links that leave the site open safely, tables can scroll. */
export function renderBody(body) {
  const headings = [];
  const used = new Set();
  const marked = new Marked({ gfm: true });
  marked.use({
    renderer: {
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens);
        let id = slugify(html) || 'section';
        for (let n = 2; used.has(id); n += 1) id = `${slugify(html)}-${n}`;
        used.add(id);
        if (depth === 2) headings.push({ id, text: html.replace(/<[^>]+>/g, '') });
        return `<h${depth} id="${id}">${html}</h${depth}>\n`;
      },
      link({ href, title, tokens }) {
        const text = this.parser.parseInline(tokens);
        const external = /^https?:\/\//.test(href);
        return `<a href="${escapeHtml(href)}"${title ? ` title="${escapeHtml(title)}"` : ''}${external ? ' rel="noopener noreferrer"' : ''}>${text}</a>`;
      },
      table(token) {
        const cell = (c, tag) => `<${tag}${c.align ? ` style="text-align:${c.align}"` : ''}>${this.parser.parseInline(c.tokens)}</${tag}>`;
        const head = `<tr>${token.header.map(c => cell(c, 'th')).join('')}</tr>`;
        const rows = token.rows.map(row => `<tr>${row.map(c => cell(c, 'td')).join('')}</tr>`).join('');
        return `<div class="table-scroll"><table><thead>${head}</thead><tbody>${rows}</tbody></table></div>\n`;
      },
    },
  });
  return { html: marked.parse(body), headings };
}

const wordCount = body => body.replace(/```[\s\S]*?```/g, ' ').replace(/[#>*_`|\[\]()-]/g, ' ').split(/\s+/).filter(Boolean).length;

/** Returns every problem found in one article. An empty list means it can be published. */
export function checkArticle({ slug, meta, body }, { tools, routes, slugs }) {
  const problems = [];
  const need = (ok, message) => { if (!ok) problems.push(message); };
  need(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug), 'file name must be lowercase words joined by hyphens');
  need(slug.length <= 70, 'file name is longer than 70 characters');
  need(typeof meta.title === 'string' && meta.title.length >= 20 && meta.title.length <= 65, 'title must be 20 to 65 characters');
  need(typeof meta.description === 'string' && meta.description.length >= 110 && meta.description.length <= 160, 'description must be 110 to 160 characters');
  need(/^\d{4}-\d{2}-\d{2}$/.test(meta.date ?? '') && !Number.isNaN(Date.parse(meta.date)), 'date must be YYYY-MM-DD');
  need(meta.updated === undefined || (/^\d{4}-\d{2}-\d{2}$/.test(meta.updated) && meta.updated >= meta.date), 'updated must be YYYY-MM-DD and not before date');
  need(BLOG_TAGS.includes(meta.tag), `tag must be one of: ${BLOG_TAGS.join(', ')}`);
  need(Array.isArray(meta.tools) && meta.tools.length >= 1 && meta.tools.length <= 6, 'tools must list 1 to 6 tool ids');
  for (const id of Array.isArray(meta.tools) ? meta.tools : []) need(tools.some(tool => tool.id === id), `tools: "${id}" is not a tool id in src/tools/registry.json`);
  need(Array.isArray(meta.faqs) && meta.faqs.length >= 3 && meta.faqs.length <= 8, 'faqs must hold 3 to 8 questions');
  for (const faq of Array.isArray(meta.faqs) ? meta.faqs : []) need(Array.isArray(faq) && faq.length === 2 && faq.every(part => typeof part === 'string' && part.trim()) && faq[0].trim().endsWith('?'), `faqs: each entry must be ["Question?", "Answer."] (${JSON.stringify(faq).slice(0, 60)})`);
  for (const related of meta.related ?? []) need(slugs.includes(related) && related !== slug, `related: "${related}" is not another article`);
  const unknown = Object.keys(meta).filter(key => !['title', 'description', 'date', 'updated', 'tag', 'tools', 'faqs', 'related'].includes(key));
  need(!unknown.length, `unknown settings: ${unknown.join(', ')}`);
  const everything = JSON.stringify(meta) + body;
  need(!everything.includes('—'), 'contains an em dash; use a plain dash or rewrite the sentence');
  need(!/^#\s/m.test(body), 'the body must not contain a level 1 heading; the title is the page heading');
  need((body.match(/^##\s/gm) ?? []).length >= 3, 'the body needs at least three "## " sections');
  need(!/<[a-z][\s\S]*?>/i.test(body.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '')), 'raw HTML is not allowed in the body');
  need(!/!\[[^\]]*\]\(https?:/.test(body), 'images must be files in this site, not links to other sites');
  const words = wordCount(body);
  need(words >= 800, `the body has ${words} words; at least 800 are needed`);
  need(words <= 2600, `the body has ${words} words; keep it under 2600`);
  const internal = [...body.matchAll(/\]\((\/[^)\s#]*)(#[^)\s]*)?\)/g)].map(match => match[1].replace(/\/$/, '') || '/');
  for (const route of internal) need(routes.includes(route), `link to ${route} does not match any page`);
  for (const id of Array.isArray(meta.tools) ? meta.tools : []) {
    const tool = tools.find(candidate => candidate.id === id);
    if (tool) need(internal.includes('/' + tool.slug) || internal.some(route => routes.includes(route) && route.startsWith('/' + tool.slug.split('/')[0] + '/')), `the body never links to /${tool.slug}, which is listed in tools`);
  }
  need(new Set(internal).size >= 3, 'link to at least three different pages of this site');
  return problems;
}

/** Reads, checks and renders every article, newest first. Throws with a full list when any article has a problem. */
export async function loadPosts() {
  const tools = JSON.parse(await readFile(path.join(ROOT, 'src/tools/registry.json'), 'utf8'));
  const landings = JSON.parse(await readFile(path.join(ROOT, 'src/tools/landings.json'), 'utf8'));
  const files = (await readdir(BLOG_DIR).catch(() => [])).filter(name => name.endsWith('.md')).sort();
  const slugs = files.map(name => name.slice(0, -3));
  const routes = [...STATIC_ROUTES, ...tools.map(tool => '/' + tool.slug), ...landings.map(landing => '/' + landing.slug), ...slugs.map(slug => '/blog/' + slug)];
  const posts = [];
  const failures = [];
  for (const name of files) {
    const slug = name.slice(0, -3);
    try {
      const { meta, body } = splitArticle(await readFile(path.join(BLOG_DIR, name), 'utf8'), name);
      const problems = checkArticle({ slug, meta, body }, { tools, routes, slugs });
      if (problems.length) { failures.push(...problems.map(problem => `${name}: ${problem}`)); continue; }
      const { html, headings } = renderBody(body);
      const words = wordCount(body);
      posts.push({
        slug, html, headings,
        meta: { ...meta, related: meta.related ?? [], updated: meta.updated ?? meta.date, minutes: Math.max(2, Math.round(words / 220)), words },
      });
    } catch (error) { failures.push(error.message); }
  }
  if (failures.length) throw new Error(`Blog articles need fixing:\n- ${failures.join('\n- ')}`);
  return posts.sort((a, b) => b.meta.date.localeCompare(a.meta.date) || a.slug.localeCompare(b.slug));
}

/** What the list pages need about each article: everything except the body. */
export const summarize = post => ({ slug: post.slug, ...post.meta });

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const posts = await loadPosts();
    console.log(`${posts.length} blog article${posts.length === 1 ? '' : 's'} OK.`);
    for (const post of posts) console.log(`  ${post.meta.date}  ${post.meta.words} words  /blog/${post.slug}`);
  } catch (error) { console.error(error.message); process.exit(1); }
}
