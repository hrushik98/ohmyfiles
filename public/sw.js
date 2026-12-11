const SHELL='ohmyfiles-shell-v2';const RUNTIME='ohmyfiles-runtime-v2';
self.addEventListener('install',event=>event.waitUntil((async()=>{const pack=await(await fetch('/offline-pack.json')).json();const cache=await caches.open(SHELL);await cache.addAll(pack.groups.core.assets);await self.skipWaiting();})()));
// An update replaces the caches of the previous version. Before they go, every saved file that the new version still
// uses unchanged is moved across, so offline packs and models a person downloaded (up to hundreds of MB) survive updates.
const readPack=async name=>{try{const response=await(await caches.open(name)).match('/offline-pack.json');return response?await response.json():null;}catch{return null;}};
async function unchanged(path,response,previous,next){
  const now=next.files?.[path];if(!now)return false;
  // Build output under /assets/ carries a content hash in its name.
  if(/^\/assets\/.+-[\w-]{8}\.\w+$/.test(path))return true;
  const before=previous?.files?.[path];if(before)return before[1]===now[1];
  // Versions from before the manifest listed hashes: keep engine files whose size still matches.
  return path.startsWith('/engines/')&&(await response.clone().blob()).size===now[0];
}
async function carryOver(old){
  const next=await readPack(SHELL);if(!next||!old.length)return;
  let previous=null;for(const name of old){previous=await readPack(name);if(previous)break;}
  const wanted=new Set(next.assets);const shell=await caches.open(SHELL);const runtime=await caches.open(RUNTIME);
  for(const name of old){const cache=await caches.open(name);for(const request of await cache.keys()){
    const path=new URL(request.url).pathname;if(path==='/offline-pack.json'||!wanted.has(path)||await shell.match(request)||await runtime.match(request))continue;
    const response=await cache.match(request);if(response&&await unchanged(path,response,previous,next))await runtime.put(request,response);
  }}
}
self.addEventListener('activate',event=>event.waitUntil((async()=>{const old=(await caches.keys()).filter(key=>key.startsWith('ohmyfiles-')&&![SHELL,RUNTIME].includes(key));try{await carryOver(old);}catch{/* Storage is full or unreadable: the update still goes ahead and the files download again when needed. */}for(const key of old)await caches.delete(key);await self.clients.claim();})()));
// Android "Share to OhMyFiles": the OS posts the files here. They go into the same local hand-off store
// the app uses between pages (src/storage/handoff.ts), then the home page opens and offers matching tools.
const HANDOFF_MAX_FILES=20;
function stashShared(files){return new Promise((resolve,reject)=>{const open=indexedDB.open('ohmyfiles-handoff',1);open.onupgradeneeded=()=>open.result.createObjectStore('handoff');open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result;const tx=db.transaction('handoff','readwrite');tx.objectStore('handoff').put({createdAt:Date.now(),files},'pending');tx.oncomplete=()=>{db.close();resolve();};tx.onerror=tx.onabort=()=>{db.close();reject(tx.error);};};});}
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(url.origin!==self.location.origin||url.pathname!=='/share-target'||event.request.method!=='POST')return;event.respondWith((async()=>{try{const form=await event.request.formData();const files=form.getAll('files').filter(f=>f instanceof File&&f.size>0).slice(0,HANDOFF_MAX_FILES);if(files.length){await stashShared(files);return Response.redirect('/?handoff=1',303);}}catch{}return Response.redirect('/',303);})());});
self.addEventListener('fetch',event=>{const request=event.request;const url=new URL(request.url);if(url.origin!==self.location.origin||request.method!=='GET')return;if(request.mode==='navigate'){event.respondWith((async()=>{try{const response=await fetch(request);if(response.ok)return response;}catch{}return await caches.match(url.pathname)||await caches.match(url.pathname.replace(/\/+$/,'')||'/')||await caches.match('/')||Response.error();})());return;}event.respondWith((async()=>{const cached=await caches.match(request,{ignoreVary:true});if(cached)return cached;const response=await fetch(request);if(response.ok&&/\.(m?js|css|wasm|woff2?|bin|bcmap|json|png|svg|onnx|gz|traineddata)$/.test(url.pathname)){const cache=await caches.open(RUNTIME);await cache.put(request,response.clone());}return response;})());});
