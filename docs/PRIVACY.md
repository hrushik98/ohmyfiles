# OhMyFiles Privacy Policy

This document describes the browser-local file architecture and the optional Jev command router.
It describes what stays local, what network traffic exists, and how to verify it.
For user-facing help, see `docs/USER_GUIDE.md`.

## Summary

Files are processed entirely on your device.
No file bytes, filenames, file content, or derived metadata are uploaded, telemetered, or sent to analytics, APIs, or crash reporters.
The browser sends a natural-language command to the same-origin `/api/jev/route` endpoint only after the user submits the command.
The server sends that command to TypeSafe's Jev API to select a tool from the registry, then returns the selected tool ID and confidence.
No file bytes, names, contents, or metadata are included in that request.
The server keeps the Jev API key and does not log command bodies or upstream responses.
The command endpoint accepts JSON only, rejects cross-origin browser requests, caps command length, and applies a best-effort per-instance rate limit.
Other network traffic is standard static asset delivery and hosting-level requests made by your browser or network.
Engines and AI models download once from the same static host and are cached for offline use.

## What stays local

Selected files are read by the browser into local memory.
Workers transform them with local WebAssembly or WebCodecs.
Previews use local object URLs.
Scratch data uses the Origin Private File System under `ohmyfiles/jobs/<job-id>`.
Optional history uses IndexedDB database `ohmyfiles-history`.
The history toggle uses `localStorage` key `ohmyfiles-enable-history`.
Settings, job options, recipe steps, and results state live in tab memory.
Save and download write to paths you choose.
Cancellation terminates the worker and removes the OPFS job directory.
None of these stores sync to any server.

## What network traffic can occur

When online, the browser fetches HTML, CSS, JavaScript, fonts, icons, prerendered tool pages, and the PWA manifest.
It fetches engine files such as WASM, workers, model weights, `.onnx`, `.bin`, and language data on first use.
It fetches `/offline-pack.json` to resolve pack groups and versions.
The service worker caches these responses under versioned names such as `ohmyfiles-runtime-<hash>`.
Hosting may observe TLS handshakes, IP addresses, request paths for public assets, response sizes, and timing.
That is inherent to serving any website and contains no file-derived content.
There are no POST or WebSocket uploads of user files in any tool flow.
The POST to `/api/jev/route` contains only the command text.
Content Security Policy restricts scripts, workers, images, media, fonts, connections, objects, frames, and forms, as configured in `nginx.conf` for static hosting or `server.mjs` for the bundled server.
The deployed policy uses `default-src 'self'`, `script-src 'self' 'wasm-unsafe-eval'`, `connect-src 'self'`, `worker-src 'self' blob:`, `img-src 'self' blob: data:`, `media-src 'self' blob:`, `object-src 'none'`, `frame-src 'none'`, and `form-action 'none'`.

## Engine and model download behavior

Engines are static files served from the app origin.
No tracking pixels or per-file tokens are attached.
Groups are `core`, `pdf`, `image`, `media`, `compatibility`, `ocr`, `transcription`, and `background_removal`.
PDF, image, and media engines load on demand per tool family.
FFmpeg WASM compatibility files load only when native codecs cannot handle the input.
Whisper transcription models load only when Transcribe runs.
Background removal ONNX models load only when that tool runs.
OCR language packs load only when OCR runs.
The Offline Status panel shows cached state per group and download size before fetching.
After caching, tools run fully offline until caches are cleared or a new deployment changes the content hash.

## Local retention and clearing

OPFS scratch is per job and removed on cancel, completion cleanup, reset, or 24-hour abandoned-job cleanup.
IndexedDB history persists only if you enabled it, and only until you select Clear All or clear site data.
The `localStorage` history toggle persists until cleared.
Cache Storage persists engines until a new version replaces them or you clear site data.
Clearing is done in browser settings under privacy, site data, or storage, or via DevTools Application storage clear.
There is no server-side copy to delete because no server-side copy exists.
Exported downloads and Save As outputs remain wherever you saved them and must be deleted manually.

## Permissions

The app does not use camera, microphone, or geolocation.
The deployment sends `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
File access requires your explicit picker, drop, paste, or folder gesture.
Save As optionally uses `showSaveFilePicker` after your click.
No background capture, notifications, or persistent sensors are requested.
Web Locks named `job-<id>` coordinate tabs locally and are not network visible.

## Telemetry

There is no analytics SDK, error beacon, attribution pixel, or file-derived logging.
History records contain tool ids, filenames, timestamps, and status, but they remain in local IndexedDB.
Diagnostic summaries, when offered in feedback flows, contain only environment fields such as app version, user agent, languages, online state, storage estimate, service worker state, tool id, and error code.
See `src/feedback/diagnostic.ts` for the exact shape.
Feedback callers must show a preview and require explicit consent before sending.
They must never auto-attach files, filenames, or file content.
Filenames in history are never transmitted by the app itself.

## How to verify

Use DevTools Network tab while processing a representative file.
Filter for document, script, WASM, fetch, and media requests.
Confirm requests are limited to app assets, engines, fonts, and `/offline-pack.json`.
Confirm no request payload contains file bytes, filenames, or extracted text.
Use the Privacy Inspector at `/privacy` as a checklist for expected asset groups.
Repeat with network disabled after caching the needed pack.
Cached tools should complete offline, which proves no server dependency.
Inspect Application storage to confirm OPFS, Cache Storage, IndexedDB, and localStorage behavior.
Review `nginx.conf`, `vite.config.ts`, `scripts/prerender.mjs`, and `src/processing/engine-registry.ts` for headers, routes, prerender output, and worker dispatch.
