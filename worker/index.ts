import { routeCommand } from '../server/jev.mjs';
import tools from '../src/tools/registry.json';
import largeAssets from './large-assets.json';

export interface Env {
  ASSETS: Fetcher;
  ENGINES: R2Bucket;
  JEV_RATE_LIMITER: RateLimit;
  JEV_API_KEY?: string;
}

// Kept identical to server.mjs and public/_headers so every response is cross-origin isolated.
const SECURITY_HEADERS: Record<string, string> = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'self'; form-action 'none'",
};

const CONTENT_TYPES: Record<string, string> = { wasm: 'application/wasm', onnx: 'application/octet-stream', js: 'text/javascript; charset=utf-8', json: 'application/json; charset=utf-8', gz: 'application/gzip' };
const LARGE_ASSETS = new Set<string>(largeAssets);
const MAX_BODY_BYTES = 8_192;

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

function withSecurityHeaders(response: Response): Response {
  const secured = new Response(response.body, response);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) secured.headers.set(name, value);
  return secured;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}

async function readLimitedBody(request: Request): Promise<string> {
  if (Number(request.headers.get('Content-Length') || 0) > MAX_BODY_BYTES) throw new HttpError(413, 'Request is too large.');
  if (!request.body) return '';
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let body = '';
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > MAX_BODY_BYTES) { await reader.cancel(); throw new HttpError(413, 'Request is too large.'); }
    body += decoder.decode(value, { stream: true });
  }
  return body + decoder.decode();
}

async function handleJev(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  try {
    if (!(request.headers.get('Content-Type') || '').toLowerCase().startsWith('application/json')) throw new HttpError(415, 'Content-Type must be application/json.');
    const origin = request.headers.get('Origin');
    if (origin && new URL(origin).host !== new URL(request.url).host) throw new HttpError(403, 'Cross-origin requests are not allowed.');
    const client = request.headers.get('CF-Connecting-IP') || 'unknown';
    const { success } = await env.JEV_RATE_LIMITER.limit({ key: client });
    if (!success) throw new HttpError(429, 'Too many suggestions. Please wait a minute and try again.');
    let command: unknown;
    try { ({ command } = JSON.parse((await readLimitedBody(request)) || '{}')); }
    catch (error) { if (error instanceof HttpError) throw error; return json(400, { error: 'Could not read that request.' }); }
    return json(200, await routeCommand(command as string, tools, env.JEV_API_KEY || ''));
  } catch (error) {
    const status = (error as { status?: number }).status;
    return json(status || 400, { error: status ? (error as Error).message : 'Could not read that request.' });
  }
}

async function serveLargeAsset(request: Request, env: Env, key: string): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  const object = request.method === 'HEAD'
    ? await env.ENGINES.head(key)
    : await env.ENGINES.get(key, { range: request.headers, onlyIf: request.headers });
  if (!object) return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('Content-Type', CONTENT_TYPES[key.split('.').pop() || ''] || headers.get('Content-Type') || 'application/octet-stream');
  headers.set('Cache-Control', 'public, max-age=86400');
  headers.set('ETag', object.httpEtag);
  headers.set('Last-Modified', object.uploaded.toUTCString());
  headers.set('Accept-Ranges', 'bytes');

  // get() returns an object without a body when an If-None-Match / If-Modified-Since precondition fails.
  if (request.method === 'GET' && !('body' in object)) return new Response(null, { status: 304, headers });
  if (request.method === 'HEAD') {
    headers.set('Content-Length', String(object.size));
    return new Response(null, { status: 200, headers });
  }
  const body = (object as R2ObjectBody).body;
  const range = object.range as { offset?: number; length?: number; suffix?: number } | undefined;
  if (range && request.headers.has('Range')) {
    const offset = range.suffix !== undefined ? object.size - range.suffix : range.offset ?? 0;
    const length = range.suffix !== undefined ? range.suffix : range.length ?? object.size - offset;
    headers.set('Content-Range', `bytes ${offset}-${offset + length - 1}/${object.size}`);
    headers.set('Content-Length', String(length));
    return new Response(body, { status: 206, headers });
  }
  headers.set('Content-Length', String(object.size));
  return new Response(body, { status: 200, headers });
}

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/jev/route') return withSecurityHeaders(await handleJev(request, env));
    // The service worker handles shared files. Without one (first visit), send the person home instead of an error.
    if (pathname === '/share-target') return withSecurityHeaders(new Response(null, { status: 303, headers: { Location: '/' } }));
    if (LARGE_ASSETS.has(pathname)) return withSecurityHeaders(await serveLargeAsset(request, env, pathname.slice(1)));
    return withSecurityHeaders(await env.ASSETS.fetch(request));
  },
} satisfies ExportedHandler<Env>;
