# OhMyFiles Release Process

This checklist covers typecheck, build, SEO, tests, licenses, manifests, Cloud Run verification, rollback, and maintenance.
It matches the current deployment shape in `Dockerfile`, `cloudbuild.yaml`, `nginx.conf`, `scripts/prerender.mjs`, and `public/manifest.webmanifest`.

## Cloud Run target

Service name is `ohmyfiles`.
Region is `asia-south1`.
Google Cloud project is `project-72f87275-3a95-4d6c-a4f`.
Public URL is `https://ohmyfiles-501745773744.asia-south1.run.app`.
The container builds with Node 24 Alpine, runs `npm ci` and `npm run build`, then serves `dist` with `nginx:1.28-alpine` on port 8080.
`nginx.conf` enforces `try_files $uri/index.html $uri =404` for prerendered routes, WASM and binary MIME handling, `sw.js` no-cache, gzip, `client_max_body_size 1k`, `server_tokens off`, COOP, COEP, Permissions-Policy, HSTS-adjacent hardening headers, and a strict CSP.
The PWA manifest is `public/manifest.webmanifest` with name, short name, description, `start_url /`, `display standalone`, theme colors, and 192 plus 512 maskable icons.

## Pre-release checklist

Run `npm run typecheck` with `tsc --noEmit` and fix all strict errors.
Run `npm run build`, which is `vite build` followed by `node scripts/prerender.mjs`.
Confirm prerender generated the home page, category pages for `pdf`, `image`, `audio`, `video`, `document`, `archive`, `text`, and `dev`, plus one page per tool in `src/tools/registry.json`.
Check each page has a unique title, meta description, canonical URL on `https://ohmyfiles.com`, H1, instructions, supported formats, FAQ markup, related tools, and JSON-LD `FAQPage` where applicable.
Confirm `dist/sitemap.xml` lists `/`, all category routes, and all tool slugs.
Confirm `dist/robots.txt` allows `/` and points to the sitemap.
Confirm `dist/offline-pack.json` contains `version`, `cacheName`, full `assets`, and grouped assets with byte sizes for `core`, `pdf`, `image`, `media`, `compatibility`, `ocr`, `transcription`, and `background_removal`.
Confirm `dist/sw.js` cache names were rewritten from `shell-v2` and `runtime-v2` to the content-hashed version.
Confirm no asset is missing from the manifest and no engine lands in the wrong group.

Run Playwright with `npm test`.
Include privacy tests that process a fixture and assert zero file-derived network requests.
Include offline tests that cache each pack, disable network, reload, and complete a representative job per group.
Include category smoke tests for PDF, image, audio, video, document, archive, text, and dev tools.
Include cancellation, large-file, corrupted-file, password-protected, unsupported-format, and storage-shortage paths using the error codes in `src/processing/errors.ts`.

Run dependency and license checks.
Review `package.json` and `package-lock.json` for unexpected additions.
Verify licenses for `ffmpeg`, `mediabunny`, `pdfjs-dist`, `pdf-lib`, `qpdf`, `tesseract.js`, `transformers`, `onnxruntime-web`, `imgly`, `fflate`, `exifr`, React, Vite, TypeScript, and Playwright.
Confirm third-party licenses are disclosed and redistributable.
Regenerate engine manifests with `node scripts/prepare-engines.mjs` before the final build, then rebuild so `offline-pack.json` hashes match shipped bytes.
Record the build id, image tag `gcr.io/$PROJECT_ID/ohmyfiles:$BUILD_ID`, `offline-pack.json` version, and Playwright report in release notes.

## Deploy and verify through actual browser processing

Build and push with Cloud Build per `cloudbuild.yaml` with a 1200 second timeout.
Deploy the tagged image to Cloud Run service `ohmyfiles` in `asia-south1`.
Confirm the service URL responds at `https://ohmyfiles-501745773744.asia-south1.run.app`.
Open the deployed URL in a clean desktop Chrome profile and a clean mobile emulation profile.
Confirm headers include COOP `same-origin`, COEP `require-corp`, Permissions-Policy with no camera, mic, or geolocation, `X-Content-Type-Options nosniff`, `Referrer-Policy no-referrer`, and the expected CSP.
Confirm `/manifest.webmanifest`, `/sitemap.xml`, `/robots.txt`, `/offline-pack.json`, and `/sw.js` load with correct content types and cache directives.
Confirm installability signals and standalone display where supported.

Process at least one file per engine through the live URL.
Merge or compress a PDF, convert an image, trim audio, transcode a short video, extract document text, unpack an archive, and run OCR plus transcription fixtures.
Confirm Download, Save As fallback, Download All, Download ZIP, and naming templates work.
Confirm history opt-in, View History, Clear All, recipe chaining, folder filtering, cancellation, and error messages behave as documented in `docs/USER_GUIDE.md`.
Confirm Offline Status caching per group, then disable network and repeat the same jobs offline.
Confirm the Privacy Inspector at `/privacy` loads and DevTools shows only asset and engine requests.
Do not mark the release stable until live browser processing passes on desktop and mobile emulation.

## Rollback, offline recovery, and cache clear

Keep the prior Cloud Run revision serving at least until verification passes.
On failure, route traffic back to the prior revision by Cloud Run revision split.
Do not delete the prior container image until the next successful release.
Record the failing image tag, `offline-pack.json` version, and failing fixture.

For clients stuck on a bad service worker or pack, instruct offline recovery without losing local projects.
First export any pending results with Download or Save As.
Do not clear OPFS or IndexedDB unless explicitly requested, because they hold scratch jobs and opt-in history under `ohmyfiles/jobs` and `ohmyfiles-history`.
In DevTools Application tab, update or bypass the service worker, then hard reload.
If assets mismatch, unregister only the app service worker caches named `ohmyfiles-runtime-*`, `shell-*`, and `runtime-*`.
Reload online once to fetch the corrected `/offline-pack.json` and `sw.js`, then re-download affected packs from Offline Status.
Only use full site-data clear as a last resort, and warn that it removes OPFS scratch, Cache Storage engines, IndexedDB history, and the `localStorage` history toggle together.
Local projects are preserved when you clear only service worker caches and re-cache packs, without touching OPFS or IndexedDB.

## Maintenance plan

Review dependencies monthly and security advisories weekly.
Update Vite, React, TypeScript, Playwright, WASM engines, and model packages in a branch with full typecheck, build, and Playwright before merging.
Recheck browser and codec behavior after each Chrome, Edge, Firefox, and Safari stable release.
Verify `VideoEncoder`, `OffscreenCanvas`, SharedArrayBuffer isolation, OPFS, `showSaveFilePicker`, WebAssembly, native audio and video decode, and FFmpeg fallback paths.
Review licenses whenever adding, upgrading, or removing `ffmpeg`, `mediabunny`, OCR data, transcription models, background removal models, fonts, or any vendored binary.
Keep test fixtures fresh for PDF text, scanned PDF, HEIC or AVIF where relevant, MP3, WAV, MP4, DOCX, XLSX, CSV, ZIP, TXT, password-protected PDF, corrupted files, oversized media, and subtitle variants.
Enforce performance budgets for initial bundle, per-pack download size, worker startup, image conversion under 5 seconds for fixtures, and short media trims on reference hardware.
Update `docs/USER_GUIDE.md`, `docs/PRIVACY.md`, and `docs/RELEASE.md` with every behavior, limit, header, pack grouping, or deployment target change.
Revalidate SEO after registry edits by inspecting titles, descriptions, canonicals, H1s, FAQs, JSON-LD, sitemap entries, and robots.
