/// <reference types="vite/client" />
declare module 'pdfjs-dist/legacy/build/pdf.worker.mjs';
// The CPU-only onnxruntime-web build has the same API as the main entry but ships no type declarations of its own.
declare module 'onnxruntime-web/wasm';
