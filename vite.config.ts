import { defineConfig } from 'vite';

export default defineConfig({
  appType: 'mpa',
  plugins: [{ name: 'static-tool-routes', configurePreviewServer(server) { server.middlewares.use((req, _res, next) => { const url = (req.url || '/').split('?')[0]; if (url !== '/' && !url.startsWith('/engines/') && !url.startsWith('/licenses/') && !url.includes('.') && !url.endsWith('/')) req.url = url + '/index.html'; next(); }); }, configureServer(server) { server.middlewares.use((req, _res, next) => { const url = (req.url || '/').split('?')[0]; if (!url.startsWith('/engines/') && !url.startsWith('/licenses/') && !url.includes('.') && url !== '/') req.url = '/index.html'; next(); }); } }],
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
});
