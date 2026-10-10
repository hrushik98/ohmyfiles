import { defineConfig } from 'vite';
import { loadEnv } from 'vite';
import { readFile } from 'node:fs/promises';
import { routeCommand } from './server/jev.mjs';

async function handleJev(req: any, res: any, apiKey: string) {
  if (req.method !== 'POST') { res.writeHead(405, { Allow: 'POST' }); res.end(); return; }
  try {
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 8_192) { const error: any = new Error('Request is too large.'); error.status = 413; throw error; }
    }
    const { command } = JSON.parse(body || '{}');
    const tools = JSON.parse(await readFile(new URL('./src/tools/registry.json', import.meta.url), 'utf8'));
    const result = await routeCommand(command, tools, apiKey);
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(result));
  } catch (error: any) {
    res.writeHead(error.status || 400, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ error: error.status ? error.message : 'Could not read that request.' }));
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
  appType: 'mpa',
  plugins: [
    { name: 'jev-api-proxy', configureServer(server) { server.middlewares.use('/api/jev/route', (req, res) => { void handleJev(req, res, env.JEV_API_KEY || process.env.JEV_API_KEY || ''); }); } },
    { name: 'static-tool-routes', configurePreviewServer(server) { server.middlewares.use((req, _res, next) => { const url = (req.url || '/').split('?')[0]; if (url !== '/' && !url.startsWith('/engines/') && !url.startsWith('/licenses/') && !url.includes('.') && !url.endsWith('/')) req.url = url + '/index.html'; next(); }); }, configureServer(server) { server.middlewares.use((req, _res, next) => { const url = (req.url || '/').split('?')[0]; if (!url.startsWith('/engines/') && !url.startsWith('/licenses/') && !url.includes('.') && url !== '/') req.url = '/index.html'; next(); }); } },
  ],
  build: {
    target: 'es2022',
    sourcemap: false,
  },
  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    },
    fs: { strict: true },
  },
  preview: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    },
  },
  };
});
