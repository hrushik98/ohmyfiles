# Processing dependencies

All runtime assets are self-hosted and bundled or copied into the static build.
No engine fetches user files from remote URLs.

| Dependency | License | Role | Loading |
| --- | --- | --- | --- |
| pdf-lib 1.17.1 | MIT | PDF page manipulation | PDF worker |
| PDF.js 6.4.299 | Apache-2.0 | PDF rendering | PDF worker, lazy operation |
| qpdf 12.4.2 (@wasm-zoo/qpdf 0.1.1) | Apache-2.0, with zlib and libjpeg notices | Encryption, decryption, compression, page assembly, metadata removal and repair | PDF worker, lazy operation, about 2.2 MB WebAssembly; license notices served in /engines/qpdf/ |
| Mediabunny 1.61.3 | MPL-2.0 | Browser codec media conversion | Media worker |
| FFmpeg core 0.12.10 | GPL-2.0-or-later | Compatibility transcoding | Explicit fallback, about 32 MB per build |
| fflate | MIT | Batch ZIP output | Lazy-loaded, asynchronous worker compression |
| React | MIT | UI | Core application |
| DM Sans and Manrope | OFL-1.1 | Self-hosted typography | Core application |
| Noto Sans Telugu 5.3.0 | OFL-1.1 | Self-hosted Telugu UI font (telugu-400/500) | Core application CSS |
| @imgly/background-removal-data 1.4.5 | Apache-2.0 | ISNet (fp16) background matting model, run with onnxruntime-web | imgly worker, explicit ~95 MB model and runtime download |
| @xenova/transformers 2.17.2 | Apache-2.0 | Local whisper-tiny transcription | whisper worker, explicit ~150 MB model download |
| tesseract.js 7.0.0 | Apache-2.0 | Local OCR + traineddata language packs | OCR pack, explicit per-language download |
| onnxruntime-web 1.21.0 | MIT | Local model runtime (imgly, transformers) | Bundled with model workers |
| exifr 7.1.3 | MIT | Image metadata inspection | Image worker |

The dependency lockfile pins the installed versions.
The current installation audit reported no known vulnerabilities.
PDF.js and FFmpeg allocations still require bounded full-file input, so the app rejects large in-memory jobs rather than promising unlimited processing.
Mediabunny reads File/Blob sources and writes to OPFS through StreamTarget when available.
Browser codec availability is checked by conversion initialization.
FFmpeg is restricted to local file and pipe protocols and never receives remote media URLs.
The FFmpeg sources and license are available at https://github.com/ffmpegwasm/ffmpeg.wasm and https://github.com/ffmpegwasm/ffmpeg.wasm-core.
The unmodified FFmpeg binary is self-hosted with its corresponding license notice.

The engine adapters isolate library objects from React components.
The UI receives only local Files, Blobs, progress messages and generic processing results.
