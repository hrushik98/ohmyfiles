/// <reference types="vite/client" />
declare module 'pdfjs-dist/legacy/build/pdf.worker.mjs';
// The CPU-only onnxruntime-web build has the same API as the main entry but ships no type declarations of its own.
declare module 'onnxruntime-web/wasm';

declare module 'virtual:blog-index' {
  export interface BlogSummary { slug: string; title: string; description: string; date: string; updated: string; tag: string; tools: string[]; related: string[]; minutes: number; words: number }
  export interface BlogPost { html: string; headings: { id: string; text: string }[]; faqs: [string, string][] }
  const index: BlogSummary[];
  export default index;
  export const loaders: Record<string, () => Promise<{ default: BlogPost }>>;
}
