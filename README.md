# OhMyFiles

Privacy-first, browser-local PDF, image, audio and video utilities.
The initial milestone contains thirteen working tools.
No file-processing API, accounts or analytics are present.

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

## Static deployment

Deploy `dist/` with the headers in `public/_headers` or use the included Nginx container.
Cloud Run serves static HTML, scripts, fonts and codecs only.
The Nginx configuration rejects non-GET file-processing requests.

```sh
gcloud builds submit --config cloudbuild.yaml
gcloud run deploy ohmyfiles --image IMAGE_URL --region asia-south1 --allow-unauthenticated --port 8080 --memory 256Mi --cpu 1 --min-instances 0 --max-instances 3
```

## Current limits

PDF jobs are limited to 150 MB and PDF-to-JPG exports to 100 pages.
Image batches are limited to 100 files and 256 MB total, with an individual decoded-image ceiling of 50 megapixels.
Native media jobs can use up to 1 GB of input with streamed Blob reading and OPFS output.
Without OPFS, native jobs are limited to 128 MB.
The compatibility engine also limits input to 128 MB because its virtual filesystem holds files in memory.
Animated GIF input becomes a single still frame.
Image output supports JPG, PNG and WebP; AVIF input requires browser decoding support.
Audio output supports WAV, MP3 and WebM; video output supports MP4 and WebM.
Offline packs include the app, PDF resources, image workers, native media workers and both FFmpeg builds.
OCR, password tools, PDF compression and the other later milestones are not implemented.
Cached files can be removed by the browser under storage pressure.

## Architecture

The registry owns navigation, search, category pages and generated SEO pages.
The shared controller validates signatures and selects dedicated workers through a generic engine interface.
Workers handle heavy processing and publish real progress or an indeterminate state.
Cancellation terminates the worker and cleans its OPFS job directory.
Startup removes abandoned job directories older than one day.
Output previews use local Blob URLs, which are revoked when disposed.
The app uses a restrictive CSP and has no third-party requests, remote fonts or analytics.
See DEPENDENCIES.md for licenses and engine limitations.
