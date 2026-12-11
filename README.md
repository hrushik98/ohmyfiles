# OhMyFiles

Privacy-first, browser-local PDF, image, audio, video, document, archive, text and developer utilities.
92 tools run entirely on your device.
No file-processing API, accounts or analytics are present.

Live at https://ohmyfiles.com

[![OhMyFiles launch film preview](docs/media/ohmyfiles-launch-film.gif)](docs/media/ohmyfiles-launch-film.mp4)

[Watch the full launch film with sound (54 s)](docs/media/ohmyfiles-launch-film.mp4)

## Run

```sh
npm ci
npm run dev
```

## Build and verify

```sh
npm run typecheck
npm run build
npx playwright install chromium
node tests/fixtures.mjs
npm test
```

Fixture generation requires FFmpeg on the development machine.
The production app never runs a server-side FFmpeg process.
The build copies self-hosted engine assets and generates static HTML from the central registry.
The Playwright suite reopens outputs, checks network activity, tests cancellation and disconnects the browser for offline verification.

## Cloudflare deployment

Production runs on Cloudflare Workers with static assets, served at https://ohmyfiles.com.
`wrangler.jsonc` configures the Worker, the asset directory, the R2 bucket and the Jev rate limiter.
The asset layer serves `dist` directly and applies the security headers in `public/_headers`.
The Worker in `worker/index.ts` only runs for `/api/*` and `/engines/*`, and it sets the same headers on everything it returns.
Cloudflare rejects single asset files larger than 25 MiB.
The build runs `scripts/large-assets.mjs`, which lists those files in `dist/.assetsignore` and `worker/large-assets.json`.
The Worker serves them from the `ohmyfiles-engines` R2 bucket at their original paths, with Range, HEAD and ETag support.
New large files are picked up automatically on the next build.

First deploy:

```sh
npx wrangler login
npx wrangler r2 bucket create ohmyfiles-engines
npx wrangler secret put JEV_API_KEY
npm run deploy
```

`npm run deploy` builds the app, uploads the large engine files to R2 and runs `wrangler deploy`.
The custom domains `ohmyfiles.com` and `www.ohmyfiles.com` are declared in `wrangler.jsonc` and attach on deploy once the zone is active in Cloudflare.
Remove any existing DNS records for those two hostnames first, because a Worker custom domain cannot replace them.
Never put `JEV_API_KEY` in `wrangler.jsonc`, a `VITE_*` variable or the repository.

Local Workers runtime:

```sh
npm run cf:dev
```

This builds the app, copies the large engine files into the local R2 simulation and starts `wrangler dev`.
Put `JEV_API_KEY` in the ignored `.dev.vars` file to test command suggestions locally.
Run the Playwright suite against it with `BASE_URL=http://localhost:8787 npm test`.

## Legacy Cloud Run deployment

The included container serves the built static assets and the same-origin Jev command proxy.
Configure `JEV_API_KEY` with Cloud Run Secret Manager before enabling command suggestions in production.

```sh
gcloud builds submit --config cloudbuild.yaml
gcloud run deploy ohmyfiles --image IMAGE_URL --region asia-south1 --allow-unauthenticated --port 8080 --memory 512Mi --cpu 1 --min-instances 0 --max-instances 3 --set-secrets=JEV_API_KEY=jev-api-key:latest
```

For local development, put `JEV_API_KEY` in the ignored `.env.local` file and run `npm run dev`.
The Playwright live Jev test runs with `node --env-file-if-exists=.env.local ./node_modules/@playwright/test/cli.js test tests/jev.spec.ts`.

## Current limits

PDF jobs are limited to 150 MB and PDF-to-JPG exports to 100 pages.
Image batches are limited to 100 files and 256 MB total, with an individual decoded-image ceiling of 50 megapixels.
Native media jobs can use up to 1 GB of input with streamed Blob reading and OPFS output.
Without OPFS, native jobs are limited to 128 MB.
The compatibility engine also limits input to 128 MB because its virtual filesystem holds files in memory.
Animated GIF input becomes a single still frame.
Image output supports JPG, PNG and WebP; AVIF input requires browser decoding support.
Audio output supports WAV, MP3 and WebM; video output supports MP4 and WebM.
Offline packs cover the app, PDF resources, image workers, native media workers, both FFmpeg builds, the OCR language data, the transcription model and the background removal model.
Each pack downloads separately from the Offline panel, and a tool reports itself offline-ready only when every pack it needs is cached.
Cached files can be removed by the browser under storage pressure.

## Architecture

The registry owns navigation, search, category pages and generated SEO pages.
The shared controller validates signatures and selects dedicated workers through a generic engine interface.
Workers handle heavy processing and publish real progress or an indeterminate state.
Cancellation terminates the worker and cleans its OPFS job directory.
Startup removes abandoned job directories older than one day.
Output previews use local Blob URLs, which are revoked when disposed.
The app uses a restrictive CSP, self-hosted fonts and no analytics.
Jev command suggestions send only user-submitted instruction text through the same-origin API proxy; file processing stays in the browser.
See DEPENDENCIES.md for licenses and engine limitations.
