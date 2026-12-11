# OhMyFiles User Guide

This guide explains how OhMyFiles processes files on your device.
It covers local processing, offline packs, browser limits, storage, and export.
For privacy specifics, see `docs/PRIVACY.md`.
For release and operations, see `docs/RELEASE.md`.

## How local processing works

You select files in a tool page.
The browser reads them into local memory.
A dedicated Web Worker runs the operation with WebAssembly or WebCodecs.
Results are returned as local Blobs for preview and download.
Your original files are never modified in place.
The app only reads what you select and writes results you explicitly download.

Workers are split by tool family.
PDF tools use `pdf.worker`.
Image tools use `image.worker`, except background removal which uses `imgly.worker`.
Audio transcription uses `whisper.worker`.
General audio and video use `media.worker`.
Document, archive, text, and developer tools use `doc.worker`.
Waveform and inspection previews use `inspect.worker`.
If a worker stops unexpectedly, you get `PROCESSING_FAILED` and the job scratch area is cleaned up.

## Offline packs and model downloads

The app shell works after first load when the service worker is registered.
Engines and models are grouped into offline packs.
Open the Offline Status panel to see which groups are cached on your device.
Groups are `core`, `pdf`, `image`, `media`, `compatibility`, `ocr`, `transcription`, and `background_removal`.
The pack manifest is `/offline-pack.json` with a content-derived `version` and `cacheName` of the form `ohmyfiles-runtime-<hash>`.
The service worker uses matching `shell-<version>` and `runtime-<version>` cache names.

The exact one-time download sizes are shown in the app, which reads them from `/offline-pack.json`.
The figures below are rounded and were correct in December 2026.
PDF engines are about 8 MB.
Media compatibility engines are about 32 MB for each of the two builds, and a device loads one of them.
The transcription model and its runtime are about 52 MB.
The background removal model and its runtime are about 96 MB.
Transcribe Audio, Remove Background and OCR PDF download their model the first time you press their button.
Before that first run, the page shows what will be downloaded and how big it is, next to the button.
Each pack row shows either `Cached on this device` or the download size.
Download requires being online.
After caching, the matching tools show `Offline - ready`.
If the required engine is missing offline, the tool shows `Offline - required engine unavailable` and fails with `ENGINE_UNAVAILABLE_OFFLINE` or `MODEL_UNAVAILABLE`.

## Browser requirements and limits

The app probes capabilities locally and shows them in error details.
Checked capabilities are `VideoEncoder`, `OffscreenCanvas`, `SharedArrayBuffer`, `crossOriginIsolated`, OPFS, `showSaveFilePicker`, and WebAssembly.
Cross-origin isolation uses `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`, set in `nginx.conf` and `vite.config.ts`.
Without isolation, multithreaded WASM falls back or fails.

Permissions are locked down by default.
The deployed `Permissions-Policy` disables `camera`, `microphone`, and `geolocation`.
The app does not request those permissions.
File access uses file pickers, drag and drop, paste, or folder pickers.
Save uses `showSaveFilePicker` where available, otherwise plain download.

Large files need native codecs first.
Compatibility mode downloads about 32 MB only if needed.
Files over 128 MB require native codecs.
A note appears for files over 100 MB that desktop processing may be faster.
If storage is short, you get `INSUFFICIENT_STORAGE`.
If memory is short, you get `INSUFFICIENT_MEMORY`.
If a format cannot be decoded or encoded here, you get `DECODER_UNAVAILABLE` or `ENCODER_UNAVAILABLE`.

## Large files and storage

Before processing, the app checks `navigator.storage.estimate()`.
It requires roughly three times the input size in free quota.
Scratch files live under OPFS at `ohmyfiles/jobs/<job-id>`.
Abandoned jobs older than 24 hours are removed on startup, unless held by a `job-<id>` Web Lock in another tab.
Cancelling a job terminates its worker and removes its OPFS directory.
Completed downloads scheduled for cleanup are removed after about 15 seconds.
Clearing site data in the browser removes OPFS, Cache Storage, IndexedDB, and localStorage together.

## Cancellation

Processing shows stage, elapsed seconds, and percent when available.
Select Cancel processing at any time.
This terminates the worker, rejects the job with `CANCELLED`, cleans OPFS, and records a `cancelled` history entry if history is enabled.
Your original files are safe because processing works on copies.
Starting a new selection also cancels the prior job version.

## History and projects

History is opt-in and local only.
Enable `Keep local history of my jobs` to store records in IndexedDB database `ohmyfiles-history`, store `jobs`, keyed by job id.
Each record holds `id`, `toolId`, timestamp, file names, and status `completed`, `failed`, or `cancelled`.
Use View History and Clear All with confirmation.
The toggle itself is stored in `localStorage` under `ohmyfiles-enable-history`.
There are no cloud projects or shared workspaces.
Your project is the set of files, options, and results in the current tab plus optional local history.

## Recipes

The custom recipe tool chains image steps in order.
Available steps are resize, convert, compress, and metadata removal.
Running a recipe maps to the `image-batch` engine with combined options for format, quality, resize mode, percent, and metadata stripping.
Step order sets processing order.
Use recipes for repeatable presets such as resize to 50 percent plus WebP plus quality 70 plus EXIF strip.

## Folder processing

Tool pages accept single files, multiple files where `supportsMultipleFiles` is true, drag and drop, clipboard paste, and folder selection.
Folder input uses `webkitdirectory` and filters entries by the tool `acceptedExtensions`.
Non-matching files in the folder are ignored.
Batch order can be changed by drag reorder or arrow buttons.
Failed files are listed by name with per-file reasons.
Totals include successful files only.
Use Retry failed files to reselect only failures.

## Export formats

Results show original bytes, output bytes, saved bytes, and reduction percent.
Each output has Download and Save As.
Download creates an object URL and clicks a hidden anchor.
Save As uses `showSaveFilePicker` with `suggestedName`, streaming the Blob to disk.
If the picker is unavailable or aborted, Download is used as fallback.
Multi-file results add Download All and Download ZIP.
ZIP is built locally with `fflate` at level 0 and named `ohmyfiles-results.zip`, with entries prefixed by index.
The optional Output Naming Template supports `{name}`, `{tool}`, `{ext}`, and `{date}` with a live preview.
Example `"{name}-processed-{date}{ext}"` produces predictable local filenames.

## Privacy Inspector

Open Privacy Inspector from the header or `/privacy`.
It documents the local processing path, cached engines, and expected network activity.
It states that file bytes, names, and metadata are never sent.
Use it alongside browser DevTools to confirm zero file-derived requests.
See `docs/PRIVACY.md` for verification steps.

## Honest capability distinctions

Crop is not redaction.
Cropping an image or trimming media changes dimensions or duration.
It does not prove removed pixels, frames, audio, subtitles, or metadata are unrecoverable from the output.
True redaction also requires removing hidden layers, embedded thumbnails, metadata, and prior revisions, then verifying the exported bytes.

Visual signature is not cryptographic signature.
The app can render a visual mark on a page or image.
That is not a PKI signature, timestamp, or tamper-evident seal.
Do not rely on it for legal non-repudiation or PDF signature validation.

Stream copy is not transcode.
Some trims remux without re-encoding when codecs allow it, which is fast and lossless.
Other edits re-encode, which changes quality, size, color, and timing precision.
The results panel reports size change so you can judge the tradeoff.

Text extraction is not OCR.
Extraction reads embedded text from PDFs and documents.
OCR recognizes text from pixels using Tesseract language packs.
Scanned pages need OCR, and output quality depends on resolution, language pack, and image noise.

Embedded images are not rendered pages.
Image extraction returns stored image objects.
Page rendering rasterizes the full page at a chosen DPI such as 72 for previews or 150 for compare.
Use extraction for source assets and rendering for visual fidelity.

Subtitle burn is not subtitle embed.
Burning draws captions into video pixels permanently.
Embedding stores a separate subtitle track that players can toggle.
Burned captions cannot be turned off, while embedded tracks depend on player support.

Metadata strip scope is limited to what the encoder rewrites.
Image re-encoding removes original metadata and may change color profiles.
Animated GIF input is converted to a single still frame.
Always re-check EXIF, XMP, ICC, and document properties in the output before sharing sensitive files.

Generated AI detail is not recovered detail.
Transcription, background removal, and enhancement infer plausible output from models.
They do not restore missing audio, pixels, or resolution.
Review AI output for hallucinations, edge errors, and lost detail before publishing.
