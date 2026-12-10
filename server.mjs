import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { routeCommand } from './server/jev.mjs';

const root = fileURLToPath(new URL('./dist/', import.meta.url));
const tools = JSON.parse(await readFile(new URL('./src/tools/registry.json', import.meta.url), 'utf8'));
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.pfb': 'application/x-font-type1', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.bcmap': 'application/octet-stream', '.onnx': 'application/octet-stream', '.gz': 'application/gzip' };
const commandRequests = new Map();

const server = createServer(async (req, res) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'self'; form-action 'none'");
  const url = new URL(req.url || '/', 'http://localhost');
  if (url.pathname === '/api/jev/route') {
    if (req.method !== 'POST') { res.writeHead(405, { Allow: 'POST' }); res.end(); return; }
    try {
      if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) { const error = new Error('Content-Type must be application/json.'); error.status = 415; throw error; }
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) { const error = new Error('Cross-origin requests are not allowed.'); error.status = 403; throw error; }
      const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
      const client = forwarded || req.socket.remoteAddress || 'unknown';
      const now = Date.now();
      const recent = (commandRequests.get(client) || []).filter(time => now - time < 60_000);
      if (recent.length >= 12) { const error = new Error('Too many suggestions. Please wait a minute and try again.'); error.status = 429; throw error; }
      recent.push(now);
      commandRequests.set(client, recent);
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 8_192) { const error = new Error('Request is too large.'); error.status = 413; throw error; }
      }
      const { command } = JSON.parse(body || '{}');
      const result = await routeCommand(command, tools, process.env.JEV_API_KEY || '');
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(result));
    } catch (error) {
      res.writeHead(error.status || 400, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: error.status ? error.message : 'Could not read that request.' }));
    }
    return;
  }
  // The service worker handles shared files. Without one (first visit), send the person home instead of an error.
  if (url.pathname === '/share-target' && req.method === 'POST') { req.resume(); res.writeHead(303, { Location: '/' }); res.end(); return; }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
  const relative = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\]|\.\.(?:[/\\]|$))+/g, '');
  let file = join(root, relative || 'index.html');
  // Every real page is prerendered, so a path with no file is a true 404. It gets the app shell with a 404 status.
  let status = 200;
  try { if ((await stat(file)).isDirectory()) file = join(file, 'index.html'); await stat(file); }
  catch { file = join(root, '404.html'); status = 404; }
  try {
    const contents = await readFile(file);
    res.writeHead(status, { 'Content-Type': mime[extname(file)] || 'application/octet-stream', 'Content-Length': contents.length, 'Cache-Control': file.endsWith('sw.js') || status === 404 ? 'no-cache' : 'public, max-age=3600' });
    if (req.method === 'HEAD') res.end(); else res.end(contents);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Not found');
  }
});

server.listen(Number(process.env.PORT || 8080), '0.0.0.0', () => console.log(`OhMyFiles listening on ${server.address().port}`));
