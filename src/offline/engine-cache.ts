export interface Pack { cacheName:string; assets: string[]; groups: Record<string,{assets:string[];bytes:number;/** Size of each file, for the model packs only. */sizes?:Record<string,number>}>; }
export async function getPack():Promise<Pack>{const response=await fetch('/offline-pack.json');if(!response.ok)throw new Error('Offline packs are available in the production build.');return response.json();}
export async function cachedGroups(){const pack=await getPack();const result:Record<string,boolean>={};for(const [name,group]of Object.entries(pack.groups))result[name]=(await Promise.all(group.assets.map(async asset=>!!await caches.match(asset)))).every(Boolean);return result;}
export async function cacheGroup(name:string,onProgress:(n:number)=>void){const pack=await getPack();const assets=name==='all'?pack.assets:pack.groups[name]?.assets;if(!assets)throw new Error('Unknown offline pack.');const cache=await caches.open(pack.cacheName);let count=0;for(const asset of assets){if(!await caches.match(asset))await cache.add(asset);onProgress(++count/assets.length);}return cachedGroups();}

/** How much of a tool is saved on this device: everything it can use, enough to run it, or not enough to start. */
export type Readiness = 'full' | 'partial' | 'none';
/** Tools whose worker branch loads the qpdf engine (see the qpdf branch in pdf.worker.ts). */
const QPDF_ENGINE_TOOLS = new Set(['pdf-protect', 'pdf-unlock', 'pdf-unlock-aadhaar', 'pdf-compress', 'pdf-repair', 'pdf-organize', 'pdf-metadata']);
/**
 * What a tool cannot start without, one test per file; a test passes when any matching file is cached.
 * The rest of its packs is data that only some files need, such as the PDF fonts and the CJK character maps.
 * Null means the tool needs its whole pack.
 */
function essentials(toolId: string, options: Record<string, unknown>): ((asset: string) => boolean)[] | null {
  if (!toolId.startsWith('pdf-')) return null;
  const tests = [(asset: string) => /^\/assets\/pdf\.worker-[\w-]+\.js$/.test(asset)];
  if (QPDF_ENGINE_TOOLS.has(toolId)) tests.push(asset => asset === '/engines/qpdf/qpdf-core.mjs', asset => asset === '/engines/qpdf/qpdf-core.wasm');
  if (toolId === 'pdf-ocr') tests.push(
    asset => asset === '/engines/tesseract/worker.min.js',
    // Tesseract loads the one build that suits this device, so any cached build will do.
    asset => /^\/engines\/tesseract\/tesseract-core-[\w-]*lstm\.wasm\.js$/.test(asset),
    asset => asset === `/engines/tesseract/${String(options.language || 'eng')}.traineddata.gz`,
  );
  return tests;
}
export async function toolReadiness(packs: string[], toolId: string, options: Record<string, unknown>): Promise<Readiness> {
  const pack = await getPack();
  const assets = packs.flatMap(name => pack.groups[name]?.assets ?? []);
  const cached = new Set((await Promise.all(assets.map(async asset => await caches.match(asset) ? asset : ''))).filter(Boolean));
  const needs = essentials(toolId, options);
  if (!needs) return assets.every(asset => cached.has(asset)) ? 'full' : 'none';
  if (!needs.every(test => assets.some(asset => test(asset) && cached.has(asset)))) return 'none';
  // OCR also lists the other languages and builds, which this run does not use.
  const optional = assets.filter(asset => !asset.startsWith('/engines/tesseract/') && !asset.startsWith('/engines/qpdf/'));
  return optional.every(asset => cached.has(asset)) ? 'full' : 'partial';
}
