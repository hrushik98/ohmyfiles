import { addHistory, getHistory, clearHistory, type HistoryRecord } from './storage/history';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-600.css';
import '@fontsource/manrope/latin-600.css';
import '@fontsource/manrope/latin-700.css';
import '@fontsource/noto-sans-telugu/telugu-400.css';
import '@fontsource/noto-sans-telugu/telugu-500.css';
import { getCatalog, getStatus, ensureDownload, deleteModel, storageUsage, type ModelEntry, type ModelStatus } from './ai/model-manager';
import { t, isLocale, type Locale } from './i18n/strings';
import { isInstallable, getInstallGuidance, onUpdateAvailable } from './pwa/install';
import { buildDiagnosticSummary, type DiagnosticSummary } from './feedback/diagnostic';
import { tools, categories, findTool, findLanding, landings, searchTools, type Landing } from './tools/registry';
import { suggestTools, extensionOf } from './tools/suggest';
import { toolDefaults } from './tools/tool-defaults';
import { SignaturePad, imageFileToPng } from './components/SignaturePad';
import { stashFiles, takeFiles, consumeHandoffFlag, handoffUrl } from './storage/handoff';
import type { ToolCategory, ToolDefinition } from './tools/registry';
import type { FileJob, JobState, OutputFile, ProcessingResult, Progress } from './processing/types';
import { validateFiles } from './processing/validation';
import { pdfPreview } from './processing/pdf-preview';
import { PdfOrganizer } from './tools/PdfOrganizer';
import { engine } from './processing/engine-registry';
import { download, saveAs, downloadZip } from './processing/download';
import { fillNameTemplate, renameOutputs } from './processing/naming';
import { cleanupAbandoned, cleanupJob } from './storage/jobs';
import { cachedGroups, cacheGroup, getPack } from './offline/engine-cache';
import { capabilities } from './capabilities/browser';
import './style.css';

function Icon({name,size=24}:{name:string;size?:number}){const paths:Record<string,React.ReactNode>={file:<><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></>,image:<><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></>,audio:<><path d="M9 18V5l12-3v13M9 9l12-3"/><ellipse cx="6" cy="18" rx="3" ry="3"/><ellipse cx="18" cy="15" rx="3" ry="3"/></>,video:<><rect x="3" y="4" width="18" height="16" rx="3"/><path d="m10 8 6 4-6 4z"/></>,search:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></>,arrow:<><path d="M5 12h14m-5-5 5 5-5 5"/></>,lock:<><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V6a4 4 0 0 1 8 0v4M12 14v3"/></>,download:<><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></>,upload:<><path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/></>,check:<path d="m5 12 4 4L19 6"/>,chevron:<path d="m6 9 6 6 6-6"/>,close:<path d="m6 6 12 12M6 18 18 6"/>,offline:<><path d="M3 8a16 16 0 0 1 18 0M6 12a10 10 0 0 1 12 0M9 16a4 4 0 0 1 6 0"/><circle cx="12" cy="20" r=".5"/></>,merge:<><path d="M5 3v4l7 6v8M19 3v4l-7 6m-4 4 4 4 4-4"/></>,resize:<><path d="M3 9V3h6m6 0h6v6M21 15v6h-6M9 21H3v-6M8 8l-5-5m13 13 5 5"/></>,compress:<><path d="M3 3l6 6m0-5v5H4m17 12-6-6m0 5v-5h5M3 21l6-6m-5 0h5v5M21 3l-6 6m5 0h-5V4"/></>};return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]||paths.file}</svg>;}
const toolIcon=(tool:ToolDefinition)=>tool.id.includes('compress')?'compress':tool.id.includes('merge')?'merge':tool.id.includes('resize')?'resize':tool.category==='pdf'?'file':tool.category;
const size=(n:number)=>n<1024?`${n} B`:n<1024**2?`${(n/1024).toFixed(1)} KB`:`${(n/1024**2).toFixed(1)} MB`;
function Privacy(){return <div className="privacy"><Icon name="lock" size={20}/><div><strong>Private by design</strong><p>Your files are processed entirely on your device and are never uploaded.</p></div></div>;}

function HistorySettings() {
  const [enabled, setEnabled] = useState(localStorage.getItem('ohmyfiles-enable-history') === 'true');
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (open && enabled) {
      getHistory().then(setHistory);
    }
  }, [open, enabled]);

  return (
    <div className="history-settings" style={{marginTop: '20px', borderTop: '1px solid var(--border)', paddingTop: '15px'}}>
      <label className="checkbox">
        <input type="checkbox" checked={enabled} onChange={e => {
          setEnabled(e.target.checked);
          localStorage.setItem('ohmyfiles-enable-history', e.target.checked ? 'true' : 'false');
        }}/>
        Keep local history of my jobs
      </label>
      {enabled && <button className="text-button" style={{marginLeft: '10px'}} onClick={() => setOpen(!open)}>{open ? 'Hide History' : 'View History'}</button>}
      
      {open && enabled && (
        <div style={{marginTop: '15px', background: 'var(--surface)', padding: '15px', borderRadius: '8px'}}>
          <div style={{display: 'flex', justifyContent: 'space-between', marginBottom: '10px'}}>
            <strong>Local Job History</strong>
            <button className="text-button" onClick={async () => {
              if (confirm('Clear all local history?')) {
                await clearHistory();
                setHistory([]);
              }
            }}>Clear All</button>
          </div>
          {history.length === 0 ? <p className="small">No history found.</p> : (
            <ul style={{listStyle: 'none', padding: 0, margin: 0, maxHeight: '200px', overflowY: 'auto'}}>
              {history.map(record => (
                <li key={record.id} style={{fontSize: '0.85em', padding: '8px 0', borderBottom: '1px solid var(--border)'}}>
                  <div style={{display: 'flex', justifyContent: 'space-between'}}>
                    <strong>{tools.find(t=>t.id===record.toolId)?.name??record.toolId}</strong>
                    <span style={{color: record.status === 'completed' ? 'green' : 'red'}}>{record.status}</span>
                  </div>
                  <div>{record.fileNames.join(', ')}</div>
                  <div style={{color: 'var(--secondary-text)'}}>{new Date(record.timestamp).toLocaleString()}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function ToolLink({tool}:{tool:ToolDefinition}){return <a className="tool-link" href={'/'+tool.slug}><span className={'tool-symbol '+tool.category}><Icon name={toolIcon(tool)}/></span><div><h3>{tool.name}</h3><p>{tool.shortDescription}</p></div><Icon name="arrow" size={19}/></a>;}

function JevCommand(){
  const [command,setCommand]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [suggestion,setSuggestion]=useState<{tool:ToolDefinition|null;confidence:number;other:boolean}|null>(null);
  async function submit(e:React.FormEvent){
    e.preventDefault();
    if(busy||!command.trim())return;
    setBusy(true);setError('');setSuggestion(null);
    try{
      const response=await fetch('/api/jev/route',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({command})});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||'Could not find a matching tool.');
      const tool=result.tool?tools.find(item=>item.id===result.tool.id)||null:null;
      setSuggestion({tool,confidence:Number(result.confidence)||0,other:!tool});
    }catch(err){setError(err instanceof Error?err.message:'Jev is unavailable. Please try again.');}
    finally{setBusy(false);}
  }
  return <section className="jev-command" aria-labelledby="jev-title">
    <div className="jev-command-copy"><span className="eyebrow">A quicker way to find your tool</span><h2 id="jev-title">Say what you want to do.</h2><p>Jev suggests a matching tool. Your files stay in your browser.</p></div>
    <form onSubmit={submit} className="jev-command-form"><label className="visually-hidden" htmlFor="jev-command-input">Describe what you want to do with a file</label><input id="jev-command-input" value={command} maxLength={500} onChange={e=>setCommand(e.target.value)} placeholder="e.g. make this PDF smaller"/><button className="primary" type="submit" disabled={busy||command.trim().length<3}>{busy?'Finding a tool…':'Find a tool'} <Icon name="arrow" size={17}/></button></form>
    <p className="jev-privacy"><Icon name="lock" size={14}/> Only this instruction is sent to Jev. Files, names, and contents stay here.</p>
    {error&&<p className="jev-feedback error" role="alert">{error}</p>}
    {suggestion&&<div className="jev-suggestion" role="status" aria-live="polite">{suggestion.other?<><div><strong>I couldn’t match that to one tool.</strong><p>Try a specific file action, such as “rotate a PDF” or “convert an image to WebP.”</p></div><a className="secondary" href="#tools">Browse all tools</a></>:suggestion.tool&&<><div className="jev-match"><span className={'tool-symbol '+suggestion.tool.category}><Icon name={toolIcon(suggestion.tool)}/></span><div><small>Suggested tool</small><strong>{suggestion.tool.name}</strong><p>{suggestion.tool.shortDescription}</p></div></div><a className="primary" href={'/'+suggestion.tool.slug}>Review tool <Icon name="arrow" size={17}/></a></>}</div>}
  </section>;
}

function PrivacyInspector() {
  return (
    <div className="privacy-inspector">
      <div className="category-heading">
        <a href="/">Home <span>/</span></a>
        <h1>Privacy Inspector<span style={{color: '#8b84d4'}}>.</span></h1>
        <p>Transparency into how OhMyFiles protects your data.</p>
      </div>
      
      <div className="tool-list">
        <div style={{ background: '#fff', padding: '2rem', borderRadius: '12px', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', maxWidth: '800px', margin: '0 auto', textAlign: 'left' }}>
          <h2>1. Local Processing Path</h2>
          <p>Every tool in OhMyFiles processes your files directly on your device inside your web browser. When you select a file:</p>
          <ul>
            <li>Your browser reads the file from disk into local memory.</li>
            <li>A dedicated Web Worker (running on a separate thread) performs the requested operation using WebAssembly or WebCodecs.</li>
            <li>The resulting data is written back to a local blob or directly to your local disk using the Origin Private File System (OPFS).</li>
          </ul>
          <p><strong>At no point is the original file, its metadata, or the result sent over any network.</strong> If you submit a natural-language tool request, only that instruction is sent to Jev so it can suggest a tool.</p>

          <h2 style={{ marginTop: '2rem' }}>2. Engines & Cached Assets</h2>
          <p>OhMyFiles downloads necessary engines and models once and caches them for offline use:</p>
          <ul>
            <li><strong>PDF.js & qpdf</strong> (approx. 5MB) - For PDF rendering and manipulation.</li>
            <li><strong>Mediabunny & FFmpeg WASM</strong> (approx. 32MB) - Used as a fallback for advanced media processing when native browser codecs fall short.</li>
            <li><strong>Whisper (Xenova)</strong> (approx. 150MB) - A speech-to-text AI model downloaded only when you use the Transcribe tool.</li>
            <li><strong>Background Removal (imgly)</strong> (approx. 50MB) - An ONNX model downloaded only when you use the Background Removal tool.</li>
          </ul>
          <p>These assets are served directly from our static host and do not contain any tracking pixels or telemetry.</p>
          
          <h2 style={{ marginTop: '2rem' }}>3. Network Activity</h2>
          <p>You can verify this by opening your browser's Developer Tools (F12) and checking the Network tab while processing a file.</p>
          <p>You will observe:</p>
          <ul>
            <li>Initial requests to load HTML, CSS, JavaScript, and fonts.</li>
            <li>Requests to download required models (.wasm, .onnx, .bin) if they aren't already cached.</li>
            <li><strong>Zero requests containing file data, file names, or metadata.</strong></li>
          </ul>
          <p>OhMyFiles uses no third-party analytics (like Google Analytics) or crash reporting services. Jev is used only to match a submitted instruction to a listed tool; file processing remains local.</p>
        </div>
      </div>
    </div>
  );
}


/** Window-level drag-and-drop and paste for the home page. Returns whether a file is being dragged over the page. */
function useFileIntake(enabled:boolean,onFiles:(files:File[])=>void){
  const [dragging,setDragging]=useState(false);
  useEffect(()=>{
    if(!enabled)return;
    let depth=0;
    const hasFiles=(e:DragEvent)=>Array.from(e.dataTransfer?.types||[]).includes('Files');
    const enter=(e:DragEvent)=>{if(!hasFiles(e))return;e.preventDefault();depth++;setDragging(true);};
    const over=(e:DragEvent)=>{if(hasFiles(e))e.preventDefault();};
    const leave=(e:DragEvent)=>{if(!hasFiles(e))return;depth=Math.max(0,depth-1);if(!depth)setDragging(false);};
    const drop=(e:DragEvent)=>{if(!hasFiles(e))return;e.preventDefault();depth=0;setDragging(false);const files=Array.from(e.dataTransfer?.files||[]);if(files.length)onFiles(files);};
    const paste=(e:ClipboardEvent)=>{const target=e.target as HTMLElement|null;if(target?.closest('input,textarea,[contenteditable=true]'))return;const files=Array.from(e.clipboardData?.files||[]);if(!files.length)return;e.preventDefault();onFiles(files.map((f,i)=>f.name&&f.name!=='image.png'?f:new File([f],`pasted-${Date.now()}${i?'-'+i:''}.${(f.type.split('/')[1]||'bin').replace('jpeg','jpg')}`,{type:f.type})));};
    window.addEventListener('dragenter',enter);window.addEventListener('dragover',over);window.addEventListener('dragleave',leave);window.addEventListener('drop',drop);window.addEventListener('paste',paste);
    return()=>{window.removeEventListener('dragenter',enter);window.removeEventListener('dragover',over);window.removeEventListener('dragleave',leave);window.removeEventListener('drop',drop);window.removeEventListener('paste',paste);};
  },[enabled,onFiles]);
  return dragging;
}

const isMac=typeof navigator!=='undefined'&&/Mac|iPhone|iPad/.test(navigator.platform||navigator.userAgent);

function HeroDrop({onFiles}:{onFiles:(files:File[])=>void}){
  const input=useRef<HTMLInputElement>(null);
  return <div className="hero-drop">
    <span className="hero-drop-icon"><Icon name="upload" size={22}/></span>
    <div className="hero-drop-copy"><strong>Drop any file to start</strong><small>PDF, image, audio, video, Word, Excel or ZIP.<span className="paste-hint"> Pasting with {isMac?'⌘V':'Ctrl+V'} works too.</span></small></div>
    <button className="primary" onClick={()=>input.current?.click()}>Choose files</button>
    <input ref={input} className="visually-hidden" type="file" multiple aria-label="Choose files to start" onChange={e=>{const files=Array.from(e.target.files||[]);e.target.value='';if(files.length)onFiles(files);}}/>
  </div>;
}

function useHandoffNavigate(){
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  async function go(tool:ToolDefinition,files:File[]){
    setBusy(tool.id);setError('');
    try{await stashFiles(files);window.location.href=handoffUrl('/'+tool.slug);}
    catch{setBusy('');setError('This browser blocked local storage, so the file could not be passed along. Open the tool and select the file there.');}
  }
  return {busy,error,go};
}

function ToolPicker({files,close}:{files:File[];close:()=>void}){
  const [showAll,setShowAll]=useState(false);
  const {busy,error,go}=useHandoffNavigate();
  const suggestions=suggestTools(files);
  const visible=showAll?suggestions:suggestions.slice(0,7);
  const total=files.reduce((sum,f)=>sum+f.size,0);
  const exts=[...new Set(files.map(f=>extensionOf(f.name)||'no extension'))];
  useEffect(()=>{const esc=(e:KeyboardEvent)=>{if(e.key==='Escape')close();};window.addEventListener('keydown',esc);return()=>window.removeEventListener('keydown',esc);},[close]);
  return <div className="panel-backdrop" onClick={close}><section className="offline-panel picker-panel" role="dialog" aria-modal="true" aria-labelledby="picker-title" onClick={e=>e.stopPropagation()}>
    <button className="panel-close" aria-label="Close" onClick={close}><Icon name="close"/></button>
    <h2 id="picker-title">What should we do with {files.length===1?'it':'them'}?</h2>
    <div className="picker-files">{files.slice(0,3).map((f,i)=><div key={i}><Icon name="file" size={16}/><span>{f.name||'Pasted file'}</span><small>{size(f.size)}</small></div>)}{files.length>3&&<small>and {files.length-3} more · {size(total)} total</small>}</div>
    {suggestions.length?<><div className="picker-list">{visible.map(t=><button key={t.id} className="picker-tool" disabled={!!busy} onClick={()=>void go(t,files)}><span className={'tool-symbol '+t.category}><Icon name={toolIcon(t)} size={20}/></span><span className="picker-tool-copy"><strong>{t.name}</strong><small>{t.shortDescription}</small></span>{busy===t.id?<span className="picker-busy">Opening…</span>:<Icon name="arrow" size={18}/>}</button>)}</div>
    {suggestions.length>visible.length&&<button className="text-button picker-more" onClick={()=>setShowAll(true)}>Show all {suggestions.length} tools</button>}</>
    :<p className="picker-empty">No tool opens {exts.join(', ')} files yet.{files.length>1?' Try one file at a time, or files of the same type.':''}</p>}
    {error&&<p role="alert" className="error">{error}</p>}
    <p className="picker-note"><Icon name="lock" size={15}/>Your {files.length===1?'file stays':'files stay'} in this browser. Nothing is uploaded.</p>
  </section></div>;
}

function ContinueWith({tool,outputs}:{tool:ToolDefinition;outputs:OutputFile[]}){
  const files=React.useMemo(()=>outputs.map(o=>new File([o.blob],o.name,{type:o.blob.type})),[outputs]);
  const {busy,error,go}=useHandoffNavigate();
  const next=suggestTools(files,tool).filter(t=>!t.acceptedExtensions.includes('.*')).slice(0,6);
  if(!next.length)return null;
  return <div className="continue-with"><h3>Keep going with {files.length===1?'this file':'these files'}</h3><div className="continue-list">{next.map(t=><button key={t.id} className="continue-chip" disabled={!!busy} onClick={()=>void go(t,files)}><span className={'tool-symbol '+t.category}><Icon name={toolIcon(t)} size={15}/></span>{busy===t.id?'Opening…':t.name}</button>)}</div>{error&&<p role="alert" className="error">{error}</p>}</div>;
}

const primaryNav:ToolCategory[]=['pdf','image','audio','video','document'];
function SiteNav({current}:{current:string}){const ref=useRef<HTMLDetailsElement>(null);useEffect(()=>{const outside=(e:Event)=>{const d=ref.current;if(d?.open&&!(e.target instanceof Node&&d.contains(e.target)))d.open=false;};const escape=(e:KeyboardEvent)=>{const d=ref.current;if(e.key==='Escape'&&d?.open){d.open=false;d.querySelector('summary')?.focus();}};document.addEventListener('click',outside);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('click',outside);document.removeEventListener('keydown',escape);};},[]);const link=(id:string,name:string,className?:string)=><a key={id+(className||'')} className={className} href={'/'+id} aria-current={current===id?'page':undefined}>{name}</a>;const secondary=(Object.keys(categories) as ToolCategory[]).filter(id=>!primaryNav.includes(id));const moreActive=current==='models'||secondary.includes(current as ToolCategory);return <nav aria-label="Main navigation">{primaryNav.map(id=>link(id,categories[id].name,'nav-primary'))}<details ref={ref} className="nav-more"><summary className={moreActive?'active':undefined}><span className="nav-more-label">More</span><span className="nav-menu-label">Menu</span><Icon name="chevron" size={15}/></summary><div className="nav-menu">{primaryNav.map(id=>link(id,categories[id].name,'nav-menu-primary'))}{secondary.map(id=>link(id,categories[id].name))}{link('models','Models')}<a className="nav-menu-mobile" href="/privacy">Privacy inspector</a></div></details></nav>;}
function App(){const path=window.location.pathname.replace(/\/$/,'')||'/';const landing=findLanding(path);const tool=findTool(path)??(landing?tools.find(t=>t.id===landing.tool):undefined);const category=path.slice(1) as ToolCategory;const [offline,setOffline]=useState(false);const [online,setOnline]=useState(navigator.onLine);const [query,setQuery]=useState('');const [active,setActive]=useState<ToolCategory|'all'>('all');const [groups,setGroups]=useState<Record<string,boolean>>({});const [locale,setLocale]=useState<Locale>(()=>{const saved=localStorage.getItem('ohmyfiles-locale');return isLocale(saved)?saved:'en';});const [updateReady,setUpdateReady]=useState(false);const [pickerFiles,setPickerFiles]=useState<File[]>([]);const dragging=useFileIntake(path==='/',setPickerFiles);
useEffect(()=>{if(path!=='/'||!consumeHandoffFlag())return;void takeFiles().then(files=>{if(files.length)setPickerFiles(files);}).catch(()=>{});},[]);
useEffect(()=>{document.documentElement.lang=locale;localStorage.setItem('ohmyfiles-locale',locale);},[locale]);
useEffect(()=>{
  const off = onUpdateAvailable(()=>setUpdateReady(true));
  const onLaunch = (params: any) => {
    const handles: any[] = params?.files || [];
    void Promise.all(handles.map(h => typeof h.getFile === 'function' ? h.getFile() : h)).then((files: File[]) => { if (files.length) setPickerFiles(files); });
  };
  if ('launchQueue' in window) (window as any).launchQueue.setConsumer(onLaunch);
  return off;
},[]);
useEffect(()=>{void cleanupAbandoned();const update=()=>setOnline(navigator.onLine);window.addEventListener('online',update);window.addEventListener('offline',update);if(import.meta.env.PROD && 'serviceWorker'in navigator){void navigator.serviceWorker.register('/sw.js').then(async()=>{await navigator.serviceWorker.ready;setGroups(await cachedGroups());}).catch(()=>{});}void cachedGroups().then(setGroups).catch(()=>{});return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};},[]);
useEffect(()=>{document.title=tool?`${landing?.name??tool.name} - Private & Offline | OhMyFiles`:categories[category]?`${categories[category].name} Tools | OhMyFiles`:path==='/'?'OhMyFiles - Your files stay yours':({'/privacy':'Privacy Inspector','/models':'Model Manager','/feedback':'Feedback','/guide':'User Guide'}[path]??'Page not found')+' | OhMyFiles';},[tool,landing,category]);
const filtered=(query?searchTools(query):tools).filter(t=>active==='all'||t.category===active);
return <><header><a className="brand" href="/" aria-label="OhMyFiles home"><span className="brand-mark"><Icon name="file" size={21}/></span>ohmyfiles<span className="brand-dot">.</span></a><SiteNav current={tool?.category??category}/><div className="header-actions"><a href="/privacy" className="header-link" aria-label="Privacy inspector" aria-current={path==='/privacy'?'page':undefined}><Icon name="lock" size={16}/><span>Privacy</span></a><button className="offline-button" onClick={()=>setOffline(true)}><span className={online?'status-dot':'status-dot disconnected'}/>{online?(groups.core?'Offline ready':'Offline status'):'Offline'}<Icon name="offline" size={17}/></button></div></header>{updateReady&&<div className="notice" role="status"><Icon name="download" size={16}/><span className="notice-text">An app update is ready. Finish or cancel any processing job first.</span><button className="text-button" onClick={()=>window.location.reload()}>Reload to update</button></div>}<InstallBanner locale={locale} online={online}/>
<main>{tool?<ToolPage key={landing?.slug??tool.id} tool={tool} landing={landing} groups={groups} online={online} refresh={()=>void cachedGroups().then(setGroups).catch(()=>{})}/>:categories[category]?<><div className="category-heading"><a href="/">All tools <span>/</span></a><h1>{categories[category].name} tools<span style={{color:categories[category].color}}>.</span></h1><p>{categories[category].description} All on your device.</p></div><div className="tool-list">{tools.filter(t=>t.category===category).map(t=><ToolLink key={t.id} tool={t}/>)}</div><Privacy/><HistorySettings/></>:path==='/privacy'?<PrivacyInspector/>:path==='/models'?<ModelManagerPage/>:path==='/feedback'?<FeedbackPage/>:path==='/guide'?<GuidePage/>:path==='/'?<><section className="hero"><div className="hero-copy"><h1>Good things.<br/>Smaller files.<br/><span>All yours.</span></h1><p>Everything you need to work with your files.<br/>PDFs, images, audio & video. Right here on your device.</p><div className="hero-proof"><span><Icon name="lock" size={15}/> Private</span><span><Icon name="check" size={16}/> No sign-up</span><span><Icon name="offline" size={17}/> Offline after download</span></div><HeroDrop onFiles={setPickerFiles}/></div><div className="hero-visual"><div className="file-composition" aria-label="PDF, image, audio and video tools"><div className="composition-label">A little less file friction.</div><a href="/pdf" className="file-tile tile-pdf"><Icon name="file" size={42}/><span>.pdf</span><small>DOCUMENTS, SORTED</small></a><a href="/image" className="file-tile tile-image"><Icon name="image" size={44}/><span>.jpg</span><small>PIXEL PERFECT</small></a><a href="/audio" className="file-tile tile-audio"><div className="wave-bars">{[16,28,42,24,52,35,18,40,25].map((n,i)=><i key={i} style={{height:n}}/>)}</div><span>.mp3</span><small>SOUND GOOD?</small></a><a href="/video" className="file-tile tile-video"><Icon name="video" size={44}/><span>.mp4</span><small>KEEP THE MOMENT</small></a><span className="local-stamp"><Icon name="lock" size={16}/>Stays on your device</span></div><div className="intro-diagram"><span><Icon name="file" size={16}/> Your file</span><Icon name="arrow" size={15}/><span>Your browser</span><Icon name="arrow" size={15}/><span><Icon name="download" size={16}/> Your download</span><small>Processed locally · Cloud upload: NONE</small></div></div></section>
<JevCommand/><section className="workspace" id="tools"><div className="search-box"><Icon name="search"/><input aria-label="Search tools" placeholder={t(locale,'searchPlaceholder')} value={query} onChange={e=>setQuery(e.target.value)}/>{query?<button aria-label="Clear search" onClick={()=>setQuery('')}><Icon name="close" size={19}/></button>:<span>{t(locale,'searchHint')}</span>}</div><div className="category-grid">{Object.entries(categories).map(([id,c])=><a href={'/'+id} key={id} className={'category-card '+id}><div><Icon name={id==='pdf'?'file':id} size={28}/><span>{String(tools.filter(t=>t.category===id).length).padStart(2,'0')} tools</span></div><h2>{c.name}<Icon name="arrow" size={22}/></h2><p>{c.description}</p></a>)}</div><div className="section-heading"><h2>{query?t(locale,'searchResults'):'Your next file fix'}</h2><span>{query?`${filtered.length} ${t(locale,'commonToolsFound')}`:'Little tools. Big relief.'}</span></div><div className="filters" aria-label="Filter tools">{(['all','pdf','image','audio','video','document','archive','text','dev','ai']as const).map(c=><button key={c} aria-pressed={active===c} className={active===c?'selected':''} onClick={()=>setActive(c)}>{c==='all'?t(locale,'categoryAll'):c==='ai'?categories.ai.name:t(locale,('category'+c[0].toUpperCase()+c.slice(1)) as any)}</button>)}</div><div className="tool-list">{filtered.map(t=><ToolLink key={t.id} tool={t}/>)}</div>{!filtered.length&&<div className="empty-results">{t(locale,'searchEmpty')}</div>}</section><section className="local-section"><div><Icon name="lock" size={30}/><h2>Your files have<br/>no business in the cloud.</h2><p>No uploads. No accounts. No awkward goodbyes to your private files. Just your browser doing the work.</p></div><div className="local-diagram"><div className="diagram-flow"><span><Icon name="file"/>Your file</span><Icon name="arrow"/><span><Icon name="resize"/>Your browser</span><Icon name="arrow"/><span><Icon name="download"/>Your download</span></div><div className="diagram-note"><span>Processed locally</span><span>Cloud upload: <strong>NONE</strong></span><span>Server processing: <strong>NONE</strong></span></div></div></section></>:<section className="category-heading"><h1>Page not found.</h1><p>That page does not exist. Find your next file fix in the tool library.</p><a href="/">Browse all tools</a></section>}</main><footer><a href="/" className="brand">ohmyfiles.</a><span>Private. Fast. Offline.</span><nav aria-label="Footer" style={{display:'flex',gap:'16px',fontSize:'11px'}}><a href="/models">Models</a><a href="/guide">Guide</a><a href="/feedback">Feedback</a><a href="/privacy">Privacy</a></nav><select className="language-select" aria-label="Language" value={locale} onChange={e=>isLocale(e.target.value)&&setLocale(e.target.value)}><option value="en">English</option><option value="te">తెలుగు (unreviewed)</option></select><button onClick={()=>setOffline(true)}>Make yourself offline ready <Icon name="arrow" size={16}/></button></footer>{pickerFiles.length>0&&<ToolPicker files={pickerFiles} close={()=>setPickerFiles([])}/>}{dragging&&<div className="drop-overlay" aria-hidden="true"><div><Icon name="upload" size={34}/><strong>Drop to see what you can do</strong><span>Your file stays on this device.</span></div></div>}{offline&&<OfflinePanel close={()=>setOffline(false)} groups={groups} setGroups={setGroups} online={online}/>}</>;
}
function OfflinePanel({close,groups,setGroups,online}:{close:()=>void;groups:Record<string,boolean>;setGroups:(g:Record<string,boolean>)=>void;online:boolean}){const [busy,setBusy]=useState('');const [progress,setProgress]=useState(0);const [error,setError]=useState('');const [bytes,setBytes]=useState<Record<string,number>>({});useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape')close();};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[close]);useEffect(()=>{void getPack().then(pack=>setBytes(Object.fromEntries(Object.entries(pack.groups).map(([k,v])=>[k,v.bytes])))).catch(e=>setError(e.message));},[]);async function cache(name:string){setBusy(name);setError('');try{setGroups(await cacheGroup(name,setProgress));}catch(e){setError(e instanceof Error?e.message:'Download failed.');}finally{setBusy('');}}return <div className="panel-backdrop" onClick={close}><section className="offline-panel" role="dialog" aria-modal="true" aria-labelledby="offline-title" onClick={e=>e.stopPropagation()}><button className="panel-close" aria-label="Close offline status" onClick={close}><Icon name="close"/></button><Icon name="offline" size={32}/><h2 id="offline-title">Take your tools with you.</h2><p>Download engines once. Keep working when the internet doesn’t.</p>{Object.entries({core:'Core app',pdf:'PDF tools',image:'Image tools',media:'Native media tools',compatibility:'Audio/video compatibility',ocr:'OCR Language Packs',transcription:'Transcription Model',background_removal:'Background Removal Model'}).map(([id,label])=><div className="pack-row" key={id}><span className={groups[id]?'pack-check':'pack-pending'}><Icon name={groups[id]?'check':'download'} size={19}/></span><div><strong>{label}</strong><small>{groups[id]?'Cached on this device':bytes[id]?`${size(bytes[id])} download`:'Not downloaded'}</small></div><button disabled={!!busy||groups[id]||!online} onClick={()=>void cache(id)}>{groups[id]?'Ready':'Download'}</button></div>)}{busy&&<p role="status">Downloading engine files: {Math.round(progress*100)}%</p>}{error&&<p role="alert" className="error">{error}</p>}<p className="pack-total">Full offline pack: {size(Object.values(bytes).reduce((a,b)=>a+b,0))}. Includes both FFmpeg builds. Models for transcription and background removal are large but keep your data private.</p><button className="primary" disabled={!!busy||!online} onClick={()=>void cache('all')}>Download Offline Pack <Icon name="download" size={18}/></button><p className="small">{online?'Online':'Offline'} · Cached engines stay in browser storage. Your browser can remove cached data under storage pressure.</p></section></div>;}
// Savings only mean something when the result is the same kind of file as the input (a smaller PDF, not a text report about a PDF).
const sameKind=(inputs:File[],outputs:OutputFile[])=>{const kinds=new Set(inputs.map(f=>extensionOf(f.name).replace('.jpeg','.jpg')));return outputs.every(f=>kinds.has(extensionOf(f.name).replace('.jpeg','.jpg')));};
const toolSlugName=(tool:ToolDefinition)=>tool.name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
// Best guess of the produced extension before the job runs, for the naming preview only. The real name always uses the real output.
function previewExt(tool:ToolDefinition,file:File,options:Record<string,string|number|boolean>){const input=extensionOf(file.name);const format='.'+String(options.format||'');if(tool.outputExtensions.length===1&&!['image','audio','video'].includes(tool.category))return tool.outputExtensions[0];if(['image','audio','video'].includes(tool.category)&&tool.outputExtensions.length>1&&tool.outputExtensions.includes(format))return format;return tool.outputExtensions.length===1?tool.outputExtensions[0]:tool.outputExtensions.includes(input)?input:tool.outputExtensions[0]??input;}
function ToolPage({tool,landing,groups,online,refresh}:{tool:ToolDefinition;landing?:Landing;groups:Record<string,boolean>;online:boolean;refresh:()=>void}){const [recipeSteps, setRecipeSteps] = useState<any[]>([]);
const [files,setFiles]=useState<File[]>([]);const [state,setState]=useState<JobState>('idle');const [error,setError]=useState('');const [result,setResult]=useState<ProcessingResult|null>(null);const [progress,setProgress]=useState<Progress>({progress:null,stage:''});const [elapsed,setElapsed]=useState(0);const [dragging,setDragging]=useState(false);const [valid,setValid]=useState(false);const [options,setOptions]=useState<Record<string,string|number|boolean>>({format:tool.category==='image'?'webp':tool.category==='video'?'mp4':tool.id==='audio-compress'?'webm':'wav',quality:82,width:1920,height:tool.category==='video'?720:1080,aspect:true,percent:50,resizeMode:'pixels',angle:90,pages:'',dpi:150,splitMode:'range',chunkSize:1,start:0,end:5,bitrate:128,videoBitrate:2000,sampleRate:44100,channels:2,compatibility:true,formPreset:'bank-photo',formWidth:200,formHeight:230,minKb:20,maxKb:50,aadhaarName:'',birthYear:'',targetKb:tool.id==='pdf-compress-size'?200:0,allowRasterize:true,...toolDefaults(tool.id),...landing?.options});
const picker=useRef<HTMLInputElement>(null);const folderPicker=useRef<HTMLInputElement>(null);const jobRef=useRef<FileJob|null>(null);const version=useRef(0);const dragged=useRef<number|null>(null);const adding=useRef(false);const group=tool.category==='audio'||tool.category==='video'?'media':tool.category==='document'||tool.category==='archive'||tool.category==='text'||tool.category==='dev'||tool.category==='ai'?'core':tool.category;const packs=[group,...(tool.id==='pdf-ocr'?['ocr']:tool.id==='audio-transcribe'?['transcription']:tool.id==='image-remove-background'?['background_removal']:[])];const ready=packs.every(pack=>groups[pack] ?? groups.core);const busy=state==='processing'||state==='validating';
useEffect(()=>{return()=>{version.current++;if(jobRef.current){void engine.cancel(jobRef.current.id);void cleanupJob(jobRef.current.id);}};},[]);
useEffect(()=>{if(!consumeHandoffFlag())return;void takeFiles().then(handed=>{if(handed.length)void select(handed);}).catch(()=>setError('The file from the previous step could not be read. Please select it again.'));},[]);
useEffect(()=>{if(state!=='processing')return;const started=Date.now();const timer=setInterval(()=>setElapsed((Date.now()-started)/1000),500);return()=>clearInterval(timer);},[state]);
async function select(selected:File[]){const token=++version.current;if(jobRef.current)void cleanupJob(jobRef.current.id);setError('');setResult(null);setValid(false);setState('file_selected');setFiles(selected);setState('validating');try{await validateFiles(selected,tool);if(token!==version.current)return;setValid(true);setState('ready');}catch(e){if(token!==version.current)return;setState('failed');setError(e instanceof Error?e.message:'Could not read files.');}}
async function run(){setError('');setResult(null);setElapsed(0);const token=++version.current;
    let finalToolId = tool.id;
    let finalOptions = {...options};
    if (tool.id === 'custom-recipe') {
      finalToolId = 'image-batch';
      finalOptions = {};
      const hasResize = recipeSteps.find(s => s.toolId === 'image-resize');
      const hasConvert = recipeSteps.find(s => s.toolId === 'image-convert');
      const hasCompress = recipeSteps.find(s => s.toolId === 'image-compress');
      const hasMeta = recipeSteps.find(s => s.toolId === 'image-remove-metadata');
      if (hasResize) { finalOptions.resizeMode = hasResize.options.resizeMode; finalOptions.percent = hasResize.options.percent; }
      if (hasConvert) { finalOptions.format = hasConvert.options.format; }
      if (hasCompress) { finalOptions.quality = hasCompress.options.quality; }
      if (hasMeta) { finalOptions.stripMeta = true; }
    }
    const job:FileJob={id:Date.now()+'-'+crypto.randomUUID(),toolId:finalToolId,inputs:files,options:finalOptions};jobRef.current=job;
setState('processing');setProgress({progress:null,stage:'Starting local worker'});try{const processed=await engine.process(job,setProgress);if(token!==version.current)return;const out={...processed,files:renameOutputs(processed.files,String(options.nameTemplate||''),files.map(f=>f.name),toolSlugName(tool))};
      // Saved before the result shows, so leaving the page straight away cannot lose the history entry.
      await addHistory({id: job.id, toolId: job.toolId, timestamp: Date.now(), fileNames: files.map(f=>f.name), status: 'completed'});if(token!==version.current)return;setResult(out);setProgress({progress:1,stage:'Completed'});setState('completed');refresh();}catch(e){if(token!==version.current)return;const message=e instanceof Error?e.message:'Processing failed';setState(message==='CANCELLED'?'cancelled':'failed');
      addHistory({id: job.id, toolId: job.toolId, timestamp: Date.now(), fileNames: files.map(f=>f.name), status: message==='CANCELLED'?'cancelled':'failed'});setError(message==='CANCELLED'?'Processing cancelled. Your original files are safe.':message);}}
async function cancel(){version.current++;if(jobRef.current)await engine.cancel(jobRef.current.id);setState('cancelled');setError('Processing cancelled. Your original files are safe.');}
async function reset(){const token=++version.current;if(jobRef.current){await engine.cancel(jobRef.current.id);await cleanupJob(jobRef.current.id);}if(token!==version.current)return;jobRef.current=null;setFiles([]);setResult(null);setError('');setState('idle');}
const set=(key:string,value:string|number|boolean)=>setOptions(o=>({...o,[key]:value}));
return <><section className="tool-heading">{landing?<div className="breadcrumb"><a href={'/'+tool.category}>{categories[tool.category].name} tools</a><span>/</span><a href={'/'+tool.slug}>{tool.name}</a><span>/</span></div>:<a className="breadcrumb" href={'/'+tool.category}>{categories[tool.category].name} tools <span>/</span></a>}<div className="heading-line"><h1>{landing?.name??tool.name}<span style={{color:categories[tool.category].color}}>.</span></h1><span className="engine-status"><span className={ready?'status-dot':'status-dot pending'}/>{online?(ready?'Online - engine cached':'Online - engine not cached'):(ready?'Offline - ready':'Offline - required engine unavailable')}</span></div><p>{landing?.description??tool.shortDescription}</p></section><div className="processing-layout"><section className="processing-workspace" aria-label="File processing workspace"><div className="workspace-top"><span><Icon name={tool.category==='pdf'?'file':tool.category} size={17}/>{categories[tool.category].name} workspace</span><span className="state-label" role="status">{state.replace('_',' ')}</span></div><input ref={picker} className="visually-hidden" type="file" aria-label="Select files" accept={tool.acceptedExtensions.join(',')} multiple={tool.supportsMultipleFiles} onChange={e=>{const chosen=Array.from(e.target.files||[]);void select(adding.current?[...files,...chosen]:chosen);adding.current=false;e.target.value='';}}/>
<input ref={folderPicker} className="visually-hidden" type="file" aria-label="Select folder" {...({"webkitdirectory":""} as any)}  directory="" onChange={e=>{
  const allFiles = Array.from(e.target.files||[]);
  const allowed = new Set(tool.acceptedExtensions.map(ext => ext.toLowerCase()));
  const validFiles = allFiles.filter(f => allowed.has('.' + f.name.split('.').pop()?.toLowerCase()));
  void select(validFiles);
  e.target.value='';
}}/>
{!files.length?<div className={'dropzone '+(dragging?'dragging':'')} onDragOver={e=>{e.preventDefault();setDragging(true);}} onDragLeave={()=>setDragging(false)} onDrop={e=>{e.preventDefault();setDragging(false);void select(Array.from(e.dataTransfer.files));}} onPaste={e=>{if(e.clipboardData.files.length)void select(Array.from(e.clipboardData.files));}} tabIndex={0} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){adding.current=false;picker.current?.click();}}}><span className={'drop-icon '+tool.category}><Icon name="upload" size={32}/></span><h2>Drop your {tool.category==='pdf'?'PDFs':tool.category==='image'?'images':'file'} here</h2><p>or give that file picker a little click.</p><button className="primary" onClick={()=>{adding.current=false;picker.current?.click();}}>Select {tool.supportsMultipleFiles?'files':'file'} <Icon name="arrow" size={18}/></button><small>{tool.formats} · {tool.supportsMultipleFiles?'Batch friendly':'One file at a time'}</small><span className="drop-privacy"><Icon name="lock" size={14}/>Files stay on your device</span></div>:<div className="selected-workspace"><div className="file-list">{files.map((file,i)=><div className="selected-file" key={i} draggable={!busy&&files.length>1} onDragStart={()=>dragged.current=i} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(dragged.current===null||busy)return;const next=[...files];const [item]=next.splice(dragged.current,1);next.splice(i,0,item);setFiles(next);dragged.current=null;}}><FilePreview file={file}/><div><strong>{file.name}</strong><small>{size(file.size)} · {file.type||'Detected from file signature'}</small></div>{files.length>1&&!busy&&<div className="file-actions"><button aria-label={'Move '+file.name+' up'} disabled={i===0} onClick={()=>setFiles(previous=>{const next=[...previous];[next[i-1],next[i]]=[next[i],next[i-1]];return next;})}>↑</button><button aria-label={'Move '+file.name+' down'} disabled={i===files.length-1} onClick={()=>setFiles(previous=>{const next=[...previous];[next[i],next[i+1]]=[next[i+1],next[i]];return next;})}>↓</button>{!result&&<button aria-label={'Remove '+file.name} onClick={()=>void select(files.filter((_,index)=>index!==i))}>×</button>}</div>}</div>)}</div>{tool.supportsMultipleFiles&&!busy&&!result&&<div className="selection-actions"><button className="text-button" onClick={()=>{adding.current=true;picker.current?.click();}}>Add more files</button><button className="text-button" onClick={()=>{adding.current=false;picker.current?.click();}}>Replace selection</button></div>}
{!result&&!busy&&<>{tool.id==='audio-trim'&&<AudioWaveform file={files[0]} start={Number(options.start)} end={Number(options.end)} set={set}/>}{tool.id==='ai-object-remove'&&files.length>0&&<MaskEditor file={files[0]} set={set}/>}{tool.id==='video-crop'&&<VideoCropper file={files[0]} options={options} set={set}/>}{tool.id==='pdf-organize'&&<PdfOrganizer file={files[0]} set={set}/>}{tool.id==='pdf-compare'&&<PdfComparer files={files}/>}{tool.id==='custom-recipe'?<RecipeBuilder steps={recipeSteps} setSteps={setRecipeSteps}/>:tool.id==='pdf-organize'?null:<Settings tool={tool} options={options} set={set}/>}{(tool.category==='audio'||tool.category==='video')&&<p className="device-note">Native codecs are tried first. Compatibility mode downloads about 32 MB only if needed. Files over 128 MB require native codecs. {files[0].size>100*1024**2?'This is a large processing job and may be faster on a desktop computer.':''}</p>}
  <details className="naming-template settings"><summary>Rename output files</summary>
    <label>Name template
      <input type="text" placeholder="{name}-{tool}{ext}" value={String(options.nameTemplate || '')} onChange={e => set('nameTemplate', e.target.value)} />
    </label>
    <p className="small">Use {"{name}"} for original name, {"{tool}"} for tool name, {"{ext}"} for the new file's extension, {"{date}"} for current date, {"{n}"} for the file number. Example: {"{name}-processed-{date}{ext}"}</p>
    {options.nameTemplate && files[0] && (
       <p className="small">Preview: {fillNameTemplate(String(options.nameTemplate), {inputName: files[0].name, outputExt: previewExt(tool, files[0], options), toolSlug: toolSlugName(tool), index: 0})}</p>
    )}
  </details>
  <button className="primary process-button"
 disabled={!valid||!files.length||(tool.id==='pdf-organize'&&!options.pages)} onClick={()=>void run()}>{tool.name} <Icon name="arrow" size={19}/></button></>}
{busy&&<div className="processing-state" aria-live="polite"><h2>{progress.stage||'Validating files'}</h2>{progress.progress===null?<div className="indeterminate" aria-label="Processing, progress unavailable"/>:<><progress max={1} value={progress.progress} aria-label="Processing progress"/><span>{Math.round(progress.progress*100)}%</span></>}<p>{elapsed.toFixed(0)} seconds · Running on your device</p><button className="secondary" onClick={()=>void cancel()}>Cancel processing</button></div>}
{result&&<div className="results"><div className="result-heading"><span className="success-icon"><Icon name="check"/></span><h2>All done. All yours.</h2></div><div className="result-stats"><div><small>Original</small><strong>{size(result.inputBytes)}</strong></div><div><small>Output</small><strong>{size(result.outputBytes)}</strong></div>{sameKind(files,result.files)?<><div><small>{result.outputBytes<result.inputBytes?'Saved':'Size change'}</small><strong>{result.outputBytes<result.inputBytes?size(result.inputBytes-result.outputBytes):'+'+size(result.outputBytes-result.inputBytes)}</strong></div>{result.outputBytes<result.inputBytes?<div><small>Reduction</small><strong>{((1-result.outputBytes/result.inputBytes)*100).toFixed(1)}%</strong></div>:<div><small>{result.files.length===1?'File':'Files'}</small><strong>{result.files.length}</strong></div>}</>:<><div><small>Format</small><strong>{[...new Set(result.files.map(f=>extensionOf(f.name).slice(1).toUpperCase()||'FILE'))].slice(0,2).join(', ')}</strong></div><div><small>{result.files.length===1?'File':'Files'}</small><strong>{result.files.length}</strong></div></>}</div>{result.failures?.length?<><p className="error">{result.failures.length} files could not be processed: {result.failures.join('; ')}. Size totals include successful files only.</p><button className="secondary" onClick={()=>{const failed=files.filter(file=>result.failures!.some(message=>message.startsWith(file.name+':')));void select(failed);}}>Retry failed files</button></>:null}{result.files.map((file,i)=><div className="output-file" key={i}><ResultPreview file={file.blob}/><div><strong>{file.name}</strong><small>{size(file.blob.size)}</small></div><button className="secondary" onClick={()=>{download(file);if(jobRef.current){const id=jobRef.current.id;setTimeout(()=>void cleanupJob(id),15000);}}}>Download <Icon name="download" size={16}/></button><button className="text-button" onClick={()=>void saveAs(file).then(()=>jobRef.current?cleanupJob(jobRef.current.id):undefined).catch(e=>setError(e.message))}>Save As</button><TextPreview file={file.blob} name={file.name} open={result.files.length===1}/></div>)}{result.files.length>1&&<div className="batch-downloads"><button className="secondary" onClick={()=>result.files.forEach(download)}>Download All <Icon name="download" size={17}/></button><button className="primary" onClick={()=>void downloadZip(result.files).catch(e=>setError(e.message))}>Download ZIP <Icon name="download" size={17}/></button></div>}<p className="small">{(result.processingTimeMs/1000).toFixed(1)}s · {result.engineUsed} · No uploads</p><ContinueWith tool={tool} outputs={result.files}/></div>}
{!busy&&<button className="text-button reset" onClick={()=>void reset()}>{result?'Process another':'Clear files'}</button>}</div>}{error&&<div className="error-message" role="alert"><strong>{state==='cancelled'?'Cancelled':'We couldn’t process this file.'}</strong><p>{error}</p><details><summary>Show technical details</summary><p>{JSON.stringify(capabilities())}</p></details></div>}<Privacy/></section><aside className="tool-guide"><h2>A few simple steps.</h2><ol>{tool.instructions.map(step=><li key={step}>{step}</li>)}</ol><div className="guide-divider"/><h3>A local kind of magic.</h3><p>Your file → Your browser → Your download</p><dl><div><dt>Cloud upload</dt><dd>NONE</dd></div><div><dt>Server processing</dt><dd>NONE</dd></div></dl><p className="small">Your original file stays untouched. You choose where the result goes.</p></aside></div><section className="tool-info"><div>{landing?<><h2>How it works</h2>{landing.intro.map(p=><p key={p}>{p}</p>)}</>:<><h2>About {tool.name}</h2><p>{tool.longDescription}</p></>}<h3>Supported formats</h3><p>{tool.formats}</p>{tool.category==='image'&&<p>Animated GIFs are converted to a single still frame. Re-encoding removes original metadata and may change color profiles.</p>}</div><div><h2>Good questions.</h2>{[...(landing?.faqs??[]),...tool.faqs.filter(([q])=>!landing?.faqs.some(([lq])=>lq===q))].filter(([q])=>q!=='Can I use this offline?').map(([q,a])=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}<details><summary>Can I use this offline?</summary><p>Download the relevant pack from Offline Status. The cached app and engines then run without an internet connection.</p></details></div></section><SizeLinks tool={tool} landing={landing}/><section className="related"><h2>A few other useful things.</h2><div className="tool-list">{tool.relatedTools.map(id=>tools.find(t=>t.id===id)).filter((t):t is ToolDefinition=>!!t).map(t=><ToolLink key={t.id} tool={t}/>)}</div></section></>;
}
function FilePreview({file}:{file:File}){const [url,setUrl]=useState('');useEffect(()=>{if(!/^image\/(jpeg|png|webp|avif|gif|bmp)$/.test(file.type))return;const next=URL.createObjectURL(file);setUrl(next);return()=>URL.revokeObjectURL(next);},[file]);if(file.type==='application/pdf')return <PdfPreview file={file}/>;return url?<img className="file-preview" src={url} alt="Selected image preview"/>:<span className="file-preview file-preview-icon"><Icon name="file"/></span>;}
function PdfPreview({file}:{file:File}){const [url,setUrl]=useState('');useEffect(()=>{let active=true;let local='';const id=Date.now()+'-'+crypto.randomUUID();void pdfPreview(file,id,()=>active).then(blob=>{if(blob&&active){local=URL.createObjectURL(blob);setUrl(local);}}).catch(()=>{});return()=>{active=false;void engine.cancel(id);if(local)URL.revokeObjectURL(local);};},[file]);return url?<img className="file-preview" src={url} alt="First PDF page preview"/>:<span className="file-preview file-preview-icon"><Icon name="file"/></span>;}
const TEXT_PREVIEW_BYTES=24*1024;
const isTextResult=(file:Blob,name:string)=>/^text\/(plain|csv|markdown|tab-separated-values)\b/.test(file.type)||file.type==='application/json'||/\.(txt|csv|tsv|md|json|log)$/i.test(name);
/** Shows the start of a text result on the page, so a result such as extracted text or metadata can be read without downloading it. */
function TextPreview({file,name,open}:{file:Blob;name:string;open:boolean}){const [text,setText]=useState<string|null>(null);const show=isTextResult(file,name);useEffect(()=>{if(!show)return;let active=true;void file.slice(0,TEXT_PREVIEW_BYTES).text().then(value=>{if(active)setText(value);});return()=>{active=false;};},[file,show]);if(!show||text===null)return null;const cut=file.size>TEXT_PREVIEW_BYTES;return <details className="text-preview" open={open}><summary>Preview</summary><pre tabIndex={0}>{text.trim()?text:'(This file is empty.)'}</pre>{cut&&<p className="small">Showing the first {size(TEXT_PREVIEW_BYTES)} of {size(file.size)}. Download the file for the rest.</p>}</details>;}
function ResultPreview({file}:{file:Blob}){const [url,setUrl]=useState('');const pdf=useMemo(()=>file.type==='application/pdf'?new File([file],'result.pdf',{type:'application/pdf'}):null,[file]);useEffect(()=>{const next=URL.createObjectURL(file);setUrl(next);return()=>URL.revokeObjectURL(next);},[file]);if(pdf)return <PdfPreview file={pdf}/>;if(file.type.startsWith('image/'))return <img className="result-preview" src={url} alt="Processed image preview"/>;if(file.type.startsWith('audio/'))return <audio controls src={url} aria-label="Processed audio preview"/>;if(file.type.startsWith('video/'))return <video controls src={url} aria-label="Processed video preview"/>;return <span className="file-preview file-preview-icon"><Icon name="file"/></span>;}
function AudioWaveform({file,start,end,set}:{file:File;start:number;end:number;set:(k:string,v:number)=>void}){const [data,setData]=useState<{duration:number;peaks:number[]}|null>(null);const [error,setError]=useState('');const [url,setUrl]=useState('');useEffect(()=>{const local=URL.createObjectURL(file);setUrl(local);const worker=new Worker(new URL('./workers/inspect.worker.ts',import.meta.url),{type:'module'});worker.onmessage=({data})=>{if(data.error)setError(data.error);else{setData(data);if(data.duration<5)set('end',data.duration);}};worker.onerror=()=>setError('Waveform preview is unavailable in this browser. Enter exact times below.');worker.postMessage({file});return()=>{worker.terminate();URL.revokeObjectURL(local);};},[file]);return <div className="waveform-editor"><h3>Choose your moment.</h3><audio src={url} controls aria-label="Original audio preview"/>{data?<><svg viewBox="0 0 560 90" role="img" aria-label="Audio waveform" onPointerDown={e=>{const rect=e.currentTarget.getBoundingClientRect();const time=Math.max(0,Math.min(data.duration,(e.clientX-rect.left)/rect.width*data.duration));set(Math.abs(time-start)<Math.abs(time-end)?'start':'end',Math.round(time*100)/100);}}>{data.peaks.map((peak,i)=><rect key={i} x={i*4} y={45-Math.max(2,peak*40)} width="2" height={Math.max(4,peak*80)} fill={i/140*data.duration>=start&&i/140*data.duration<=end?'#597d3c':'#bdc8b0'}/>)}</svg><label>Selection start<input type="range" min="0" max={Math.max(0,end-.01)} step="0.01" value={start} onChange={e=>set('start',Number(e.target.value))}/></label><label>Selection end<input type="range" min={start+.01} max={data.duration} step="0.01" value={end} onChange={e=>set('end',Number(e.target.value))}/></label><p>{start.toFixed(2)}s → {end.toFixed(2)}s · {data.duration.toFixed(2)}s total. Click the waveform to move the nearest selection boundary.</p></>:<p>{error||'Reading your waveform locally…'}</p>}</div>;}

function VideoCropper({file, options, set}: {file: File; options: Record<string, string|number|boolean>; set: (k: string, v: number) => void}) {
  const [url, setUrl] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  
  useEffect(() => {
    const local = URL.createObjectURL(file);
    setUrl(local);
    return () => URL.revokeObjectURL(local);
  }, [file]);

  const handleLoadedMetadata = () => {
    if (!videoRef.current) return;
    const { videoWidth, videoHeight } = videoRef.current;
    if (!options.cropWidth) set('cropWidth', videoWidth);
    if (!options.cropHeight) set('cropHeight', videoHeight);
  };

  const vw = Number(options.cropWidth) || 100;
  const vh = Number(options.cropHeight) || 100;
  const vx = Number(options.cropX) || 0;
  const vy = Number(options.cropY) || 0;

  return (
    <div className="waveform-editor">
      <h3>Select crop area.</h3>
      <div style={{ position: 'relative', display: 'inline-block' }}>
        <video ref={videoRef} src={url} controls style={{ maxWidth: '100%', display: 'block' }} onLoadedMetadata={handleLoadedMetadata} />
        {videoRef.current && (
          <div style={{
            position: 'absolute',
            border: '2px dashed #fff',
            boxShadow: '0 0 0 9999px rgba(0,0,0,0.5)',
            left: `${(vx / videoRef.current.videoWidth) * 100}%`,
            top: `${(vy / videoRef.current.videoHeight) * 100}%`,
            width: `${(vw / videoRef.current.videoWidth) * 100}%`,
            height: `${(vh / videoRef.current.videoHeight) * 100}%`,
            pointerEvents: 'none'
          }} />
        )}
      </div>
      <p>Fine-tune coordinates below:</p>
    </div>
  );
}



function RecipeBuilder({steps, setSteps}: {steps: {toolId: string, options: any}[]; setSteps: (v: any) => void}) {
  const availableTools = tools.filter(t => t.id.startsWith('image-') && t.id !== 'image-batch' && t.id !== 'image-exif');
  
  return (
    <div className="recipe-builder" style={{border: '1px solid var(--border)', padding: '15px', borderRadius: '8px', marginBottom: '20px'}}>
      <h3>Recipe Steps</h3>
      {steps.map((step, i) => {
        const t = tools.find(x => x.id === step.toolId);
        return (
          <div key={i} style={{padding: '10px', background: 'var(--surface)', marginBottom: '10px', borderRadius: '4px'}}>
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
              <strong>{i+1}. {t?.name}</strong>
              <button className="text-button" onClick={() => {
                const copy = [...steps]; copy.splice(i, 1); setSteps(copy);
              }}>Remove</button>
            </div>
            {/* Extremely simplified settings */}
            {step.toolId === 'image-resize' && <p className="small">Resize to 50%</p>}
            {step.toolId === 'image-convert' && <p className="small">Convert to WebP</p>}
            {step.toolId === 'image-compress' && <p className="small">Quality 70%</p>}
            {step.toolId === 'image-remove-metadata' && <p className="small">Strip EXIF</p>}
          </div>
        )
      })}
      
      <div style={{display: 'flex', gap: '10px', flexWrap: 'wrap'}}>
        {availableTools.map(t => (
          <button key={t.id} className="secondary" onClick={() => {
            const defaults: any = {};
            if (t.id === 'image-resize') { defaults.resizeMode = 'percentage'; defaults.percent = 50; }
            if (t.id === 'image-convert') { defaults.format = 'webp'; }
            if (t.id === 'image-compress') { defaults.quality = 0.7; }
            setSteps([...steps, { toolId: t.id, options: defaults }]);
          }}>+ {t.name}</button>
        ))}
      </div>
    </div>
  );
}

function PdfComparer({files}: {files: File[]}) {
  const [page1, setPage1] = useState(1);
  const [page2, setPage2] = useState(1);
  const [meta, setMeta] = useState<{numPages1: number, numPages2: number, text1: string, text2: string}|null>(null);
  const [img1, setImg1] = useState<string|null>(null);
  const [img2, setImg2] = useState<string|null>(null);
  const [mode, setMode] = useState<'side-by-side'|'overlay'|'text'>('side-by-side');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    if (files.length < 2) return;
    setLoading(true);
    const id = Date.now() + '-' + crypto.randomUUID();
    engine.process({
      id,
      toolId: 'pdf-compare-render',
      inputs: [files[0], files[1]],
      options: { page1, page2, dpi: 150 }
    }, () => {}).then(async result => {
      if (!active) return;
      const metaFile = result.files.find(f => f.name === 'meta.json');
      if (metaFile) {
        const metadata = JSON.parse(await metaFile.blob.text());
        setMeta(metadata);
      }
      const p1File = result.files.find(f => f.name === 'page1.jpg');
      const p2File = result.files.find(f => f.name === 'page2.jpg');
      if (p1File) setImg1(URL.createObjectURL(p1File.blob));
      if (p2File) setImg2(URL.createObjectURL(p2File.blob));
      setLoading(false);
    }).catch(console.error);

    return () => { active = false; };
  }, [files, page1, page2]);

  if (files.length < 2) return <p className="device-note">Please select two PDFs to compare.</p>;

  return (
    <div className="pdf-comparer" style={{marginTop: '20px', marginBottom: '20px'}}>
      <div style={{display: 'flex', gap: '10px', marginBottom: '15px', justifyContent: 'center'}}>
        <button className={mode === 'side-by-side' ? 'primary' : 'secondary'} onClick={() => setMode('side-by-side')}>Side by Side</button>
        <button className={mode === 'overlay' ? 'primary' : 'secondary'} onClick={() => setMode('overlay')}>Overlay</button>
        <button className={mode === 'text' ? 'primary' : 'secondary'} onClick={() => setMode('text')}>Text Diff</button>
      </div>

      {loading && <p style={{textAlign: 'center'}}>Rendering pages...</p>}

      <div style={{display: 'flex', gap: '20px', alignItems: 'flex-start'}}>
        <div style={{flex: 1, textAlign: 'center'}}>
          <div style={{marginBottom: '10px'}}>
            <strong>{files[0].name}</strong> (Page {page1} of {meta?.numPages1 || '?'})<br/>
            <button disabled={page1 <= 1} onClick={() => setPage1(p => p - 1)}>Prev</button>
            <button disabled={page1 >= (meta?.numPages1 || 1)} onClick={() => setPage1(p => p + 1)}>Next</button>
          </div>
        </div>
        <div style={{flex: 1, textAlign: 'center'}}>
          <div style={{marginBottom: '10px'}}>
            <strong>{files[1].name}</strong> (Page {page2} of {meta?.numPages2 || '?'})<br/>
            <button disabled={page2 <= 1} onClick={() => setPage2(p => p - 1)}>Prev</button>
            <button disabled={page2 >= (meta?.numPages2 || 1)} onClick={() => setPage2(p => p + 1)}>Next</button>
          </div>
        </div>
      </div>

      {!loading && (
        <div style={{position: 'relative', width: '100%', overflow: 'hidden', border: '1px solid var(--border)', background: 'var(--surface)'}}>
          {mode === 'side-by-side' && (
            <div style={{display: 'flex', width: '100%'}}>
              <div style={{flex: 1, borderRight: '1px solid var(--border)'}}>
                {img1 ? <img src={img1} style={{width: '100%', display: 'block'}} /> : <p>No page</p>}
              </div>
              <div style={{flex: 1}}>
                {img2 ? <img src={img2} style={{width: '100%', display: 'block'}} /> : <p>No page</p>}
              </div>
            </div>
          )}
          {mode === 'overlay' && (
            <div style={{position: 'relative', width: '100%', minHeight: '500px'}}>
               {img1 && <img src={img1} style={{width: '100%', position: 'absolute', top: 0, left: 0, opacity: 0.5, mixBlendMode: 'multiply'}} />}
               {img2 && <img src={img2} style={{width: '100%', position: 'absolute', top: 0, left: 0, opacity: 0.5, mixBlendMode: 'multiply', filter: 'hue-rotate(180deg)'}} />}
            </div>
          )}
          {mode === 'text' && (
            <div style={{display: 'flex', width: '100%', textAlign: 'left', padding: '15px'}}>
              <div style={{flex: 1, borderRight: '1px solid var(--border)', paddingRight: '10px', whiteSpace: 'pre-wrap', wordBreak: 'break-word'}}>{meta?.text1}</div>
              <div style={{flex: 1, paddingLeft: '10px', whiteSpace: 'pre-wrap', wordBreak: 'break-word'}}>{meta?.text2}</div>
            </div>
          )}
        </div>
      )}
      <p className="device-note" style={{marginTop: '15px'}}>Comparison is visual and entirely local. No download required.</p>
    </div>
  );
}

/** Links between a tool and its preset pages, so each common size is one click away. */
function SizeLinks({tool,landing}:{tool:ToolDefinition;landing?:Landing}){const list=landings.filter(l=>l.tool===tool.id&&l.slug!==landing?.slug);if(!list.length)return null;return <section className="size-links-section"><h2>{landing?'Other common sizes.':'Common sizes, ready to go.'}</h2><div className="size-links">{landing&&<a href={'/'+tool.slug}>Any size</a>}{list.map(l=><a key={l.slug} href={'/'+l.slug} title={l.name}>{l.short}</a>)}</div></section>;}
const FORM_PRESETS:{id:string;label:string;w?:number;h?:number;min?:number;max?:number}[]=[
  {id:'bank-photo',label:'Bank exam photo: 200×230 px, 20-50 KB',w:200,h:230,min:20,max:50},
  {id:'bank-signature',label:'Bank exam signature: 140×60 px, 10-20 KB',w:140,h:60,min:10,max:20},
  {id:'bank-thumb',label:'Bank exam left thumb: 240×240 px, 20-50 KB',w:240,h:240,min:20,max:50},
  {id:'bank-declaration',label:'Bank exam declaration: 800×400 px, 50-100 KB',w:800,h:400,min:50,max:100},
  {id:'ssc-photo',label:'SSC GD photo: 3.5×4.5 cm, 20-50 KB',w:350,h:450,min:20,max:50},
  {id:'ssc-signature',label:'SSC signature: 6×2 cm, 10-20 KB',w:300,h:100,min:10,max:20},
  {id:'under-20',label:'Under 20 KB, keeps the shape',w:0,h:0,min:0,max:20},
  {id:'under-50',label:'Under 50 KB, keeps the shape',w:0,h:0,min:0,max:50},
  {id:'under-100',label:'Under 100 KB, keeps the shape',w:0,h:0,min:0,max:100},
  {id:'under-200',label:'Under 200 KB, keeps the shape',w:0,h:0,min:0,max:200},
  {id:'custom',label:'Custom size'},
];
function Settings({tool,options:o,set}:{tool:ToolDefinition;options:Record<string,string|number|boolean>;set:(k:string,v:string|number|boolean)=>void}){const number=(key:string,label:string,min:number,max:number,step=1)=><label>{label}<input type="number" value={Number(o[key]??0)} min={min} max={max} step={step} onChange={e=>set(key,Number(e.target.value))}/></label>;const fallbacks:[string,string][]=[];useEffect(()=>{for(const [key,value] of fallbacks)set(key,value);});const select=(key:string,label:string,items:[string,string][])=>{const value=items.some(([v])=>v===String(o[key]))?String(o[key]):items[0][0];if(value!==String(o[key]))fallbacks.push([key,value]);return <label>{label}<select value={value} onChange={e=>set(key,e.target.value)}>{items.map(([value,name])=><option value={value} key={value}>{name}</option>)}</select></label>;};
return <fieldset className="settings"><legend>Make it yours</legend><div className="settings-grid">{tool.category==='image'&&<>
{tool.id==='image-batch'&&<>
  {select('format','Output format',[['webp','WebP'],['jpg','JPG'],['png','PNG'],['avif','AVIF']])}
  <label>Quality <span>{String(o.quality)}%</span><input type="range" min={1} max={100} value={Number(o.quality)} onChange={e=>set('quality',Number(e.target.value))}/></label>
  {select('resizeMode','Resize by',[['none','Do not resize'],['pixels','Pixels'],['percentage','Percentage']])}
  {o.resizeMode==='percentage'?number('percent','Scale (%)',1,400):o.resizeMode==='pixels'?<>
    {number('width','Width (px)',1,16384)}
    {o.aspect===false&&number('height','Height (px)',1,16384)}
    <label className="checkbox"><input type="checkbox" checked={o.aspect!==false} onChange={e=>set('aspect',e.target.checked)}/>Keep aspect ratio</label>
  </>:null}
</>}
{tool.id!=='image-form-size'&&select('format','Output format',[['webp','WebP'],['jpg','JPG'],['png','PNG'],['avif','AVIF']])}{tool.id!=='image-metadata'&&tool.id!=='image-form-size'&&<label>Quality <span>{String(o.quality)}%</span><input type="range" min={1} max={100} value={Number(o.quality)} onChange={e=>set('quality',Number(e.target.value))}/></label>}{tool.id==='image-compress'&&number('width','Maximum width (px)',1,16384)}{tool.id==='image-resize'&&<>{select('resizeMode','Resize by',[['pixels','Pixels'],['percentage','Percentage']])}{o.resizeMode==='percentage'?number('percent','Scale (%)',1,400):<>{number('width','Width (px)',1,16384)}{o.aspect===false&&number('height','Height (px)',1,16384)}<label className="checkbox"><input type="checkbox" checked={o.aspect!==false} onChange={e=>set('aspect',e.target.checked)}/>Keep aspect ratio</label></>}</>}
{tool.id==='image-form-size'&&<>
  <label className="span-2">Form preset<select value={String(o.formPreset)} onChange={e=>{const preset=FORM_PRESETS.find(p=>p.id===e.target.value);set('formPreset',e.target.value);if(preset?.w!==undefined){set('formWidth',preset.w);set('formHeight',preset.h!);set('minKb',preset.min!);set('maxKb',preset.max!);}}}>{FORM_PRESETS.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
  {([['formWidth','Width (px)',0,8000],['formHeight','Height (px)',0,8000],['minKb','Minimum size (KB)',0,10000],['maxKb','Maximum size (KB)',1,10000]] as const).map(([key,label,min,max])=><label key={key}>{label}<input type="number" value={Number(o[key]??0)} min={min} max={max} onChange={e=>{set(key,Number(e.target.value));set('formPreset','custom');}}/></label>)}
  <p className="small">Set width or height to 0 to keep the original. With both set, the photo is cropped evenly from the edges to fit. With neither set, a large photo is scaled down only as much as the size limit needs. Bank exam presets follow IBPS and RRB notifications. Presets use commonly published requirements, which exam bodies change, so check your notification.</p>
</>}
{tool.id==='image-blur-pixelate'&&<>
  {select('effect', 'Effect', [['blur', 'Blur'], ['pixelate', 'Pixelate']])}
  {number('x', 'Region X (px)', 0, 16384)}
  {number('y', 'Region Y (px)', 0, 16384)}
  {number('width', 'Region Width (px)', 10, 16384)}
  {number('height', 'Region Height (px)', 10, 16384)}
  {o.effect==='blur'?number('strength', 'Blur Strength', 1, 100):number('strength', 'Pixel Size', 2, 100)}
  <p className="small">Visual obscuring does not guarantee underlying information cannot be inferred.</p>
</>}

{tool.id==='image-borders'&&<>
  {number('borderWidth', 'Border Width (px)', 0, 1000)}
  <label>Border Color<input type="color" value={String(o.borderColor || '#000000')} onChange={e=>set('borderColor',e.target.value)}/></label>
  {number('radius', 'Corner Radius (px)', 0, 1000)}
  <label>Background Color (if transparent)<input type="color" value={String(o.bgColor || '#ffffff')} onChange={e=>set('bgColor',e.target.value)}/></label>
</>}

{tool.id==='image-collage'&&<>
  {number('cols', 'Columns', 1, 20)}
  {number('gap', 'Gap (px)', 0, 500)}
  {number('padding', 'Padding (px)', 0, 500)}
  <label>Background Color<input type="color" value={String(o.bgColor || '#ffffff')} onChange={e=>set('bgColor',e.target.value)}/></label>
  <p className="small">The order of inputs determines the layout left-to-right, top-to-bottom.</p>
</>}

{tool.id==='image-sprite-sheet'&&<>
  {number('cols', 'Columns (0 = auto)', 0, 100)}
  {number('gap', 'Gap (px)', 0, 500)}
  {number('padding', 'Padding (px)', 0, 500)}
</>}


{tool.id==='image-palette'&&<>
  {number('count', 'Number of Colors', 1, 20)}
  {select('format', 'Output Format', [['json', 'JSON'], ['txt', 'Text List']])}
</>}

{tool.id==='image-svg-rasterizer'&&<>
  {number('width', 'Target Width (px)', 1, 16384)}
  {select('format', 'Format', [['png', 'PNG'], ['jpeg', 'JPEG']])}
  {o.format==='jpeg'&&<label>Quality <span>{String(o.quality)}%</span><input type="range" min={1} max={100} value={Number(o.quality)} onChange={e=>set('quality',Number(e.target.value))}/></label>}
  <p className="small">SVG files are rasterized locally. No external resources are loaded.</p>
</>}

{tool.id==='media-gif-extract'&&<>
  {select('output', 'Output', [['zip', 'ZIP Archive'], ['images', 'Individual Images']])}
</>}

{tool.id==='media-create-gif'&&<>
  {number('fps', 'Frames Per Second', 1, 60)}
  {number('width', 'Max Width', 10, 1920)}
  <label className="checkbox"><input type="checkbox" checked={o.loop!==false} onChange={e=>set('loop',e.target.checked)}/>Loop infinitely</label>
</>}


{tool.id==='audio-pitch'&&<>
  {number('semitones', 'Pitch Shift (Semitones)', -24, 24)}
  {select('format', 'Output Format', [['mp3', 'MP3'], ['wav', 'WAV'], ['aac', 'AAC']])}
</>}

{tool.id==='audio-reverse'&&<>
  {select('format', 'Output Format', [['mp3', 'MP3'], ['wav', 'WAV'], ['aac', 'AAC']])}
  <p className="small">Reverses the audio stream completely.</p>
</>}

{tool.id==='video-merge'&&<>
  {select('format', 'Output Format', [['mp4', 'MP4'], ['webm', 'WebM']])}
  <p className="small">Videos will be concatenated in the order they were uploaded. Videos should ideally have the same dimensions and frame rate.</p>
</>}

{tool.id==='video-loop'&&<>
  {number('count', 'Loop Count', 2, 100)}
  {select('format', 'Output Format', [['mp4', 'MP4'], ['webm', 'WebM']])}
</>}

{tool.id==='video-reverse'&&<>
  <label className="checkbox"><input type="checkbox" checked={o.audio!==false} onChange={e=>set('audio',e.target.checked)}/>Reverse Audio as well</label>
  {select('format', 'Output Format', [['mp4', 'MP4'], ['webm', 'WebM']])}
  <p className="small">Note: Reversing video can take a significant amount of memory and time for large files.</p>
</>}

{tool.id==='video-metadata'&&<>
  {select('action', 'Action', [['view', 'View Metadata'], ['strip', 'Strip Metadata (Export Clean Video)']])}
  {o.action==='strip'&&select('format', 'Output Format', [['mp4', 'MP4'], ['webm', 'WebM']])}
</>}

{tool.id==='image-metadata'&&<p className="small">Re-encoding strips embedded metadata. JPG is lossy; select PNG for lossless pixel encoding.</p>}</>}
{tool.id==='pdf-split'&&<>{select('splitMode','Split mode',[['range','Extract page ranges'],['every','Every page'],['chunks','Every N pages']])}{o.splitMode==='chunks'&&number('chunkSize','Pages per file',1,1000)}</>}{(tool.id==='pdf-rotate'||tool.id==='pdf-split'&&o.splitMode==='range')&&<label>Page ranges (blank for all)<input value={String(o.pages)} placeholder="1-3, 6, 9-12" onChange={e=>set('pages',e.target.value)}/></label>}{tool.id==='pdf-rotate'&&select('angle','Rotation',[['90','90° clockwise'],['270','90° counterclockwise'],['180','180°']])}{tool.id==='pdf-to-jpg'&&select('dpi','Resolution',[['72','72 DPI'],['150','150 DPI'],['300','300 DPI']])}{tool.id==='pdf-merge'&&<p className="small">Drag files to reorder, or use the arrow buttons. All pages are included.</p>}{tool.id==='pdf-ocr'&&select('language','Language',[['eng','English'],['spa','Spanish'],['fra','French']])}{tool.id==='pdf-protect'&&<><label>Password<input type="password" autoComplete="new-password" value={String(o.password||'')} onChange={e=>set('password',e.target.value)}/></label><label>Confirm password<input type="password" autoComplete="new-password" value={String(o.confirmPassword||'')} onChange={e=>set('confirmPassword',e.target.value)}/></label><p className="small">{o.confirmPassword&&o.confirmPassword!==o.password?'The passwords do not match yet.':'Encrypted with AES-256. Nobody can open the file without this password, including us, so keep it safe.'}</p></>}{tool.id==='pdf-unlock'&&<><label>Password<input type="password" autoComplete="off" value={String(o.password||'')} onChange={e=>set('password',e.target.value)}/></label><p className="small">Leave it blank if the PDF opens without a password and you only want to remove printing, copying or editing restrictions.</p></>}{tool.id==='pdf-unlock-aadhaar'&&<><label>Name as printed on your Aadhaar<input value={String(o.aadhaarName||'')} autoComplete="off" spellCheck={false} placeholder="e.g. Suresh Kumar" onChange={e=>set('aadhaarName',e.target.value)}/></label><label>Year of birth<input inputMode="numeric" autoComplete="off" value={String(o.birthYear||'')} placeholder="e.g. 1990" onChange={e=>set('birthYear',e.target.value.replace(/\D/g,'').slice(0,4))}/></label><p className="small">{(()=>{const letters=String(o.aadhaarName||'').toUpperCase().replace(/[^A-Z]/g,'').slice(0,4);const year=String(o.birthYear||'');return letters&&year.length===4?<>Password to try: <strong>{letters+year}</strong>. Close variations are tried too.</>:'The password is the first four letters of your name in capitals plus your birth year.';})()} These details stay on this device.</p></>}{tool.id==='pdf-compress'&&<>{select('level','Compression level',[['light','Light: lossless, fastest'],['balanced','Balanced: lossless, smallest'],['strong','Strong: also recompresses images']])}<p className="small">{o.level==='strong'?'Strong stores suitable images as JPEG, which can soften fine detail. Text stays sharp and selectable.':'Lossless: every page looks exactly the same. For scans try Strong, or Compress PDF to Size when you need a hard size limit.'}</p></>}{tool.id==='pdf-compress-size'&&<><div className="span-2"><label>Target size (KB)<input type="number" min={10} max={100000} value={Number(o.targetKb)} onChange={e=>set('targetKb',Number(e.target.value))}/></label><div className="size-chips" role="group" aria-label="Common sizes">{([[100,'100 KB'],[200,'200 KB'],[300,'300 KB'],[500,'500 KB'],[1024,'1 MB'],[2048,'2 MB']] as const).map(([value,label])=><button type="button" key={value} aria-pressed={Number(o.targetKb)===value} onClick={()=>set('targetKb',value)}>{label}</button>)}</div></div><label className="checkbox"><input type="checkbox" checked={o.allowRasterize!==false} onChange={e=>set('allowRasterize',e.target.checked)}/>If needed, turn pages into images to reach the size (text will no longer be selectable)</label><p className="small">Lossless compression comes first, then photos inside the PDF are recompressed. Pages only become images as a last resort, and only if you allow it.</p></>}


{tool.id==='pdf-from-images'&&<>
  {select('pageSize', 'Page size', [['a4', 'A4'], ['letter', 'Letter'], ['original', 'Same as each image']])}
  {select('fit', 'Image fit', [['contain', 'Whole image'], ['cover', 'Fill the page']])}
  {select('margin', 'Margin', [['0', 'None'], ['18', 'Small (6 mm)'], ['36', 'Large (13 mm)']])}
  <label>Background color<input type="color" value={String(o.bgColor || '#ffffff')} onChange={e=>set('bgColor',e.target.value)}/></label>
  {select('targetKb', 'Size limit', [['0', 'No limit'], ['100', 'Under 100 KB'], ['200', 'Under 200 KB'], ['300', 'Under 300 KB'], ['500', 'Under 500 KB'], ['1024', 'Under 1 MB'], ['2048', 'Under 2 MB']])}
  <p className="small">Pages follow the order of the images above. A4 and Letter pages turn sideways for wide images. Fill the page may cut off the edges of the image. With a size limit, photos are recompressed until the PDF fits.</p>
</>}

{tool.id==='pdf-extract-text'&&<>
  {select('outputMode', 'Output Mode', [['single', 'Single TXT File'], ['zip', 'ZIP (Per-page TXT)']])}
  <p className="small">Note: This extracts existing text. It does not perform OCR on scanned images.</p>
</>}

{tool.id==='pdf-add-blank-pages'&&<>
  {select('position', 'Insert position', [['end', 'At the end'], ['start', 'At the beginning'], ['after', 'After a page']])}
  {o.position === 'after' && number('afterPage', 'After page number', 1, 10000, 1)}
  {number('count', 'Number of blank pages', 1, 100, 1)}
  {select('blankSize', 'Page size', [['match', 'Match nearby page'], ['a4', 'A4'], ['letter', 'Letter']])}
</>}


{tool.id==='pdf-annotate'&&<>
  {select('type', 'What to add', [['text', 'Text'], ['image', 'Image']])}
  {o.type==='image'?<label>Image<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0];if(file)void imageFileToPng(file).then(url=>set('image',url),()=>set('image',''));}}/></label>:<label>Text<input type="text" value={String(o.text||'')} onChange={e=>set('text',e.target.value)}/></label>}
  <label>Pages (blank for all)<input type="text" value={String(o.pages||'')} placeholder="1-3, 5" onChange={e=>set('pages',e.target.value)}/></label>
  {o.type==='image'?number('imageWidth', 'Image width (pt)', 1, 5000):number('size', 'Font size (pt)', 4, 144)}
  {number('x', 'From left edge (pt)', 0, 5000)}
  {number('y', 'From top edge (pt)', 0, 5000)}
  <p className="small">Positions are measured from the top-left corner of the page as you see it. 72 pt is one inch, and an A4 page is 595 by 842 pt. Text uses a built-in font for Latin letters, numbers and common punctuation.</p>
</>}

{tool.id==='pdf-headers-footers'&&<>
  <label>Header<input type="text" value={String(o.headerText??'')} placeholder="For example: Confidential" onChange={e=>set('headerText',e.target.value)}/></label>
  <label>Footer<input type="text" value={String(o.footerText??'')} placeholder="Page {n} of {total}" onChange={e=>set('footerText',e.target.value)}/></label>
  {select('align', 'Alignment', [['center', 'Center'], ['left', 'Left'], ['right', 'Right']])}
  {number('fontSize', 'Font size (pt)', 4, 72)}
  <p className="small">Use {'{n}'} for the page number and {'{total}'} for the number of pages. Leave a field empty to skip it. Text uses a built-in font for Latin letters, numbers and common punctuation.</p>
</>}

{tool.id==='pdf-export-options'&&<>
  {select('exportMode', 'Export as', [['flatten', 'Flattened copy'], ['grayscale', 'Grayscale copy']])}
  <p className="small">{o.exportMode==='grayscale'?'Every page is redrawn in shades of gray at 150 DPI. Text is no longer selectable.':'Form fields and annotations become part of the page and can no longer be edited.'}</p>
</>}
{tool.id==='pdf-to-html'&&<>
  <p className="small">Exports an offline-capable HTML file with embedded images representing the visual layout of each page.</p>
</>}

{tool.id==='pdf-page-numbers'&&<>
  {select('position', 'Position', [['bottom-center', 'Bottom center'], ['bottom-left', 'Bottom left'], ['bottom-right', 'Bottom right'], ['top-center', 'Top center'], ['top-left', 'Top left'], ['top-right', 'Top right']])}
  <label>Format<input value={String(o.format ?? '')} placeholder="Page {n} of {total}" onChange={e=>set('format', e.target.value)}/></label>
  {number('size', 'Font size', 6, 72)}
  <p className="small">{'{n}'} is the page number and {'{total}'} the page count. Latin letters only.</p>
</>}
{tool.id==='pdf-watermark'&&<>
  <label>Watermark text<input value={String(o.watermarkText ?? '')} placeholder="CONFIDENTIAL" onChange={e=>set('watermarkText', e.target.value)}/></label>
  {number('opacity', 'Opacity (%)', 1, 100, 10)}
  {select('angle', 'Direction', [['45', 'Diagonal'], ['0', 'Horizontal'], ['90', 'Vertical']])}
  <p className="small">The text is centred and sized to fit every page. Latin letters only.</p>
</>}
{tool.id==='pdf-redact'&&<>
  <p className="small">This tool will rasterize the pages to guarantee redaction. Text will no longer be selectable.</p>
  {select('dpi', 'Resolution (DPI)', [['72', '72 DPI (Fast)'], ['150', '150 DPI (Balanced)'], ['300', '300 DPI (High Quality)']])}
  {number('x', 'Redact X (px)', 0, 2000, 10)}
  {number('y', 'Redact Y (px)', 0, 2000, 10)}
  {number('width', 'Redact Width (px)', 50, 2000, 10)}
  {number('height', 'Redact Height (px)', 50, 2000, 10)}
  {number('page', 'Page to redact (0 for all)', 0, 1000, 1)}
</>}
{tool.id==='pdf-crop'&&<><p className="small">Trims each edge of every page as you see it. Content outside the new edges is hidden, not deleted, so use Redact PDF for anything private.</p>
  {number('marginTop', 'Trim from top (mm)', 0, 1000, 1)}
  {number('marginBottom', 'Trim from bottom (mm)', 0, 1000, 1)}
  {number('marginLeft', 'Trim from left (mm)', 0, 1000, 1)}
  {number('marginRight', 'Trim from right (mm)', 0, 1000, 1)}
</>}
{tool.id==='pdf-flatten'&&<>
  <p className="small">This will permanently burn form fields and annotations into the document.</p>
</>}
{tool.id==='pdf-repair'&&<>
  <p className="small">Rebuilds the cross-reference table and recovers every object that can still be read. Results are not guaranteed.</p>
</>}
{tool.id==='pdf-metadata'&&<>
  {select('action', 'Action', [['view', 'View metadata'], ['remove', 'Remove metadata (download a clean copy)']])}
  <p className="small">{o.action==='remove'?'Removes the title, author, subject, keywords, creation date, software names and XMP metadata. Only the last-modified date is kept. Pages stay exactly the same.':'Shows the title, author, dates, software names and XMP metadata. Your PDF is not changed.'}</p>
</>}
{tool.id==='image-crop'&&<>
  {select('aspect', 'Aspect Ratio', [['free', 'Free'], ['1:1', 'Square (1:1)'], ['16:9', 'Widescreen (16:9)'], ['4:3', 'Standard (4:3)']])}
  {select('rotate', 'Rotate', [['0', '0°'], ['90', '90° Clockwise'], ['270', '90° Counter-Clockwise'], ['180', '180°']])}
  <label className="checkbox"><input type="checkbox" checked={o.flipH===true} onChange={e=>set('flipH',e.target.checked)}/>Flip Horizontally</label>
</>}
{tool.id==='video-rotate'&&<>
  {select('rotate', 'Rotate', [['0', '0°'], ['90', '90° Clockwise'], ['270', '90° Counter-Clockwise'], ['180', '180°']])}
  <label className="checkbox"><input type="checkbox" checked={o.flipH===true} onChange={e=>set('flipH',e.target.checked)}/>Flip Horizontally</label>
  <label className="checkbox"><input type="checkbox" checked={o.flipV===true} onChange={e=>set('flipV',e.target.checked)}/>Flip Vertically</label>
  <label className="checkbox"><input type="checkbox" checked={o.mute===true} onChange={e=>set('mute',e.target.checked)}/>Remove Audio</label>
</>}
{tool.id==='video-thumbnails'&&<>
  {number('interval', 'Extract a frame every N seconds', 0.1, 3600, 1)}
</>}
{tool.id==='audio-fade'&&<>
  {number('fadeIn', 'Fade in (seconds)', 0, 60, 0.1)}
  {number('fadeOut', 'Fade out (seconds)', 0, 60, 0.1)}
</>}
{tool.id==='pdf-sign'&&<>
  <SignaturePad value={String(o.signatureImage||'')} onChange={url=>set('signatureImage',url)}/>
  {select('signPage', 'Sign on', [['last', 'Last page'], ['first', 'First page'], ['all', 'Every page'], ['custom', 'Choose a page']])}
  {o.signPage==='custom'&&number('page', 'Page number', 1, 10000, 1)}
  {select('signPosition', 'Position', [['bottom-right', 'Bottom right'], ['bottom-center', 'Bottom center'], ['bottom-left', 'Bottom left'], ['top-right', 'Top right'], ['top-left', 'Top left']])}
  {number('signWidth', 'Width (% of page width)', 5, 100, 5)}
</>}

{(tool.category==='audio'||tool.category==='video')&&tool.id!=='audio-transcribe'&&<>{select('format','Output format',tool.category==='video'?[['mp4','MP4 (H.264)'],['webm','WebM (VP9)']]:[['wav','WAV (uncompressed)'],['mp3','MP3 (compatibility engine)'],['webm','WebM (Opus)']])}{o.format!=='wav'&&select('bitrate','Audio bitrate',[['64','64 kbps'],['96','96 kbps'],['128','128 kbps'],['192','192 kbps'],['256','256 kbps'],['320','320 kbps']])}{select('sampleRate','Sample rate',[['44100','44.1 kHz'],['48000','48 kHz']])}{select('channels','Channels',[['1','Mono'],['2','Stereo']])}
{tool.id==='audio-transcribe'&&<>
  {select('outputFormat','Export format',[['txt','Plain Text (.txt)'],['srt','Subtitles (.srt)'],['vtt','WebVTT (.vtt)']])}
  {select('language','Language',[['en','English'],['es','Spanish'],['fr','French'],['de','German'],['hi','Hindi'],['te','Telugu'],['auto','Auto-detect (may be uncertain)']])}
  <p className="small">Local 30s-chunk transcription. No diarization, translation or summarization. Noise, overlap, accents, music and code-switching reduce accuracy.</p>
</>}
{tool.id==='audio-merge'&&<label className="checkbox"><input type="checkbox" checked={o.crossfade===true} onChange={e=>set('crossfade',e.target.checked)}/>Add crossfade between tracks</label>}
{tool.id==='audio-normalize'&&select('normalizeLevel','Normalization Level',[['peak','Peak Normalization (0dB)'],['loudness','Loudness Normalization (-14 LUFS)']])}
{tool.id==='audio-speed'&&<>
  {number('speed','Speed multiplier (e.g. 1.5)',0.5,2.0,0.1)}
  <label className="checkbox"><input type="checkbox" checked={o.preservePitch!==false} onChange={e=>set('preservePitch',e.target.checked)}/>Preserve pitch</label>
</>}

{tool.id==='audio-trim'&&<>{number('start','Start (seconds)',0,86400,.1)}{number('end','End (seconds)',.1,86400,.1)}</>}{tool.category==='video'&&<>
{tool.id==='video-convert'&&<label className="checkbox"><input type="checkbox" checked={o.remux===true} onChange={e=>set('remux',e.target.checked)}/>Attempt fast remux (no re-encoding, may fail if codecs are incompatible)</label>}

{tool.id==='video-mix-audio'&&<>
  {select('mixMode','Audio mode',[['replace','Replace video audio'],['mix','Mix with video audio']])}
</>}

{tool.id==='video-trim'&&<>
  {number('start','Start (seconds)',0,86400,.1)}
  {number('end','End (seconds)',.1,86400,.1)}
  <label className="checkbox"><input type="checkbox" checked={o.fastTrim===true} onChange={e=>set('fastTrim',e.target.checked)}/>Fast mode (cut at nearest keyframe, no re-encoding)</label>
</>}
{tool.id==='video-crop'&&<>
  {number('cropWidth','Crop width (px)',1,8192)}
  {number('cropHeight','Crop height (px)',1,8192)}
  {number('cropX','X offset (px)',0,8192)}
  {number('cropY','Y offset (px)',0,8192)}
</>}
{select('height','Resolution',[['0','Original'],['1080','1080p'],['720','720p'],['480','480p'],['360','360p']])}{number('videoBitrate','Video bitrate (kbps)',100,50000)}</>}<label className="checkbox"><input type="checkbox" checked={o.compatibility===true} onChange={e=>set('compatibility',e.target.checked)}/>Use local compatibility engine if needed</label>{tool.id==='audio-compress'&&o.format==='wav'&&<p className="small">WAV is uncompressed. Choose MP3 or WebM to reduce file size.</p>}</>}
{tool.id==='xlsx-to-csv'&&<><label>Sheet (name or 0-based index)<input value={String(o.sheet ?? '0')} placeholder="0" onChange={e=>set('sheet',e.target.value)}/></label><label className="checkbox"><input type="checkbox" checked={o.safeExport!==false} onChange={e=>set('safeExport',e.target.checked)}/>Safe-export: neutralize =, +, - and @ to block formula injection</label><p className="small">Values and cached results only. Formatting, charts and macros are ignored. Formulas are never recalculated.</p></>}
{tool.id==='csv-to-xlsx'&&<>{select('delimiter','Delimiter',[['','Auto-detect'],[',','Comma'],['\t','Tab']])}<label className="checkbox"><input type="checkbox" checked={o.safeExport!==false} onChange={e=>set('safeExport',e.target.checked)}/>Store =,+,-,@ cells as text (never live formulas)</label><p className="small">Every cell is stored as text. Leading zeros and date-like strings are preserved.</p></>}
{tool.id==='csv-filter'&&<><label>Filter text (blank = all rows)<input value={String(o.query ?? '')} placeholder="e.g. paid" onChange={e=>set('query',e.target.value)}/></label><label>Column (name, index or all)<input value={String(o.column ?? 'all')} placeholder="all" onChange={e=>set('column',e.target.value)}/></label>{select('mode','Match mode',[['contains','Contains'],['equals','Equals']])}<label>Keep columns (comma names/indexes, blank = all)<input value={String(o.columns ?? '')} placeholder="blank = all" onChange={e=>set('columns',e.target.value)}/></label><label className="checkbox"><input type="checkbox" checked={o.hasHeader!==false} onChange={e=>set('hasHeader',e.target.checked)}/>First row is a header</label></>}
{tool.id==='text-search'&&<><label>Search term<input value={String(o.query ?? '')} placeholder="e.g. ERROR" onChange={e=>set('query',e.target.value)}/></label><label className="checkbox"><input type="checkbox" checked={o.caseSensitive===true} onChange={e=>set('caseSensitive',e.target.checked)}/>Case-sensitive</label><p className="small">First 1000 matches shown so large files stay interactive. Encoding uncertainty is reported.</p></>}
{tool.id==='text-diff'&&<p className="small">Select exactly two files. Compared as text with no type coercion. Up to 100k lines each.</p>}
{tool.id==='hex-view'&&<>{number('offset','Offset (bytes)',0,1073741824)}{number('length','Length (bytes)',1024,262144)}<p className="small">Paged output. Large files are never fully rendered.</p></>}
{tool.id==='base64-tool'&&<>{select('mode','Mode',[['encode','Encode to base64'],['decode','Decode base64 to bytes']])}</>}
{(tool.id==='docx-extract-text'||tool.id==='docx-to-markdown'||tool.id==='docx-to-text')&&<p className="small">Text extraction only. Fonts, layout and exact Office fidelity are not preserved. Macros and remote resources are ignored.</p>}
{(tool.id==='doc-metadata'||tool.id==='sheet-inspect'||tool.id==='archive-inspect'||tool.id==='mime-inspect')&&<p className="small">Inspection only. Files are never executed.</p>}
{(tool.id==='archive-extract')&&<p className="small">Limits: 1000 entries, 500 MB total, 100x ratio. Traversal paths refused. 7z/RAR not supported.</p>}
{(tool.id==='hash-file')&&<p className="small">SHA for integrity, CRC32 for accidents, base64/hex for representation.</p>}
{tool.id==='image-remove-background'&&<>
  {select('background','Background',[['transparent','Transparent'],['white','White'],['black','Black'],['green','Studio green']])}
  {number('feather','Edge softening (px)',0,4)}
  <p className="small">The cutout is an estimate. Check hair, glass and shadows, and keep your original.</p>
</>}
{tool.id==='ai-upscale'&&<>
  {select('scale','Scale factor',[['2','2x'],['4','4x']])}
  {select('method','Interpolation',[['bilinear','Bilinear (fast)'],['bicubic','Bicubic (smoother)']])}
  <p className="small">PNG only, up to 16 MP input. Added detail is inferred mathematically, never recovered.</p>
</>}
{tool.id==='ai-object-remove'&&<p className="small">Paint the mask above, or attach a mask PNG as a second file. The filled area is reconstructed from neighbours, not recovered. Keyboard: [ and ] change brush size.</p>}
{tool.id==='ai-doc-search'&&<><label>Search term<input value={String(o.query ?? '')} placeholder="e.g. invoice" onChange={e=>set('query',e.target.value)}/></label><label className="checkbox"><input type="checkbox" checked={o.caseSensitive===true} onChange={e=>set('caseSensitive',e.target.checked)}/>Case-sensitive</label><p className="small">Exact local matching. First 1000 hits reported with context. Not semantic search.</p></>}
{tool.id==='ai-doc-summarize'&&<>{number('sentences','Sentences to keep',1,20)}<p className="small">Extractive summary with source references. Generated output - verify against the source.</p></>}
{tool.id==='ai-doc-classify'&&<p className="small">Transparent keyword rules with matched terms and heuristic confidence. Not a trained model.</p>}
</div></fieldset>;}
function InstallBanner({locale,online}:{locale:Locale;online:boolean}) {
  const [dismissed,setDismissed]=useState(()=>localStorage.getItem('ohmyfiles-install-dismissed')==='true');
  const [prompt,setPrompt]=useState<any>(null);
  useEffect(()=>{
    const capture=(e:Event)=>{e.preventDefault();setPrompt(e);};
    window.addEventListener('beforeinstallprompt',capture);
    return()=>window.removeEventListener('beforeinstallprompt',capture);
  },[]);
  const [showHow,setShowHow]=useState(false);
  if(dismissed||!online||!isInstallable())return null;
  const guidance=getInstallGuidance();
  const dismiss=()=>{try{localStorage.setItem('ohmyfiles-install-dismissed','true');}catch{}setDismissed(true);};
  return <div className="notice" role="status"><Icon name="download" size={16}/><span className="notice-text">{t(locale,'installPrompt')}</span>{prompt?<button className="notice-action" onClick={()=>{prompt.prompt();setPrompt(null);}}>Install now</button>:<button className="text-button" aria-expanded={showHow} onClick={()=>setShowHow(v=>!v)}>How to install</button>}<button className="text-button notice-dismiss" onClick={dismiss}>{t(locale,'installDismiss')}</button>{showHow&&!prompt&&<ul className="notice-detail">{guidance.map(g=><li key={g}>{g}</li>)}</ul>}</div>;
}

function MaskEditor({file,set}:{file:File;set:(k:string,v:string|number|boolean)=>void}) {
  const [brush,setBrush]=useState(24);
  const [erase,setErase]=useState(false);
  const [strokes,setStrokes]=useState(0);
  const imgRef=useRef<HTMLCanvasElement>(null);
  const maskRef=useRef<HTMLCanvasElement>(null);
  const undo=useRef<string[]>([]);
  const redo=useRef<string[]>([]);
  const drawing=useRef(false);
  useEffect(()=>{
    const local=URL.createObjectURL(file);
    const img=new Image();
    img.onload=()=>{
      for(const c of [imgRef.current,maskRef.current]){if(!c)return;const max=640;const s=Math.min(1,max/Math.max(img.width,img.height));c.width=Math.round(img.width*s);c.height=Math.round(img.height*s);}
      imgRef.current?.getContext('2d')?.drawImage(img,0,0,imgRef.current.width,imgRef.current.height);
      const m=maskRef.current?.getContext('2d');if(m){m.fillStyle='#000';m.fillRect(0,0,maskRef.current!.width,maskRef.current!.height);}
      set('maskDataUrl','');
      URL.revokeObjectURL(local);
    };
    img.src=local;
    return()=>URL.revokeObjectURL(local);
  },[file]);
  const snapshot=()=>{const c=maskRef.current;if(c&&undo.current.length<20)undo.current.push(c.toDataURL());redo.current=[];};
  const restore=(stack:React.MutableRefObject<string[]>,other:React.MutableRefObject<string[]>)=>{const c=maskRef.current;if(!c||!stack.current.length)return;other.current.push(c.toDataURL());const img=new Image();img.onload=()=>{c.getContext('2d')?.drawImage(img,0,0);exportMask();};img.src=stack.current.pop()!;setStrokes(s=>s+1);};
  const exportMask=()=>{const c=maskRef.current;if(c)set('maskDataUrl',c.toDataURL('image/png'));};
  const paint=(e:React.PointerEvent)=>{
    const c=maskRef.current;if(!c||!drawing.current)return;
    const ctx=c.getContext('2d');if(!ctx)return;
    const r=c.getBoundingClientRect();
    const x=(e.clientX-r.left)/r.width*c.width,y=(e.clientY-r.top)/r.height*c.height;
    ctx.fillStyle=erase?'#000':'#fff';
    ctx.beginPath();ctx.arc(x,y,brush/2,0,Math.PI*2);ctx.fill();
  };
  useEffect(()=>{
    const keys=(e:KeyboardEvent)=>{
      if(e.key==='[')setBrush(b=>Math.max(2,b-4));
      if(e.key===']')setBrush(b=>Math.min(200,b+4));
      if(e.key.toLowerCase()==='e')setErase(v=>!v);
    };
    window.addEventListener('keydown',keys);
    return()=>window.removeEventListener('keydown',keys);
  },[]);
  return <div className="waveform-editor"><h3>Paint what to remove.</h3><p>White areas are reconstructed. {strokes===0?'No mask yet - paint over the object.':`${strokes} mask edit${strokes===1?'':'s'} ready.`} Erase with the E key, resize with [ ].</p><div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'12px'}}><div><small>Source</small><canvas ref={imgRef} style={{width:'100%',borderRadius:'6px'}}/></div><div><small>Mask (white = remove)</small><canvas ref={maskRef} style={{width:'100%',borderRadius:'6px',cursor:'crosshair',touchAction:'none'}} onPointerDown={e=>{drawing.current=true;snapshot();(e.target as HTMLElement).setPointerCapture(e.pointerId);paint(e);}} onPointerMove={paint} onPointerUp={()=>{drawing.current=false;exportMask();setStrokes(s=>s+1);}}/></div></div><div style={{display:'flex',gap:'12px',alignItems:'center',marginTop:'12px',flexWrap:'wrap'}}><label>Brush size ({brush}px)<input type="range" min={2} max={200} value={brush} onChange={e=>setBrush(Number(e.target.value))} style={{width:'140px'}}/></label><label>Exact size<input type="number" min={2} max={200} value={brush} onChange={e=>setBrush(Math.min(200,Math.max(2,Number(e.target.value))))} style={{width:'70px'}}/></label><label className="checkbox"><input type="checkbox" checked={erase} onChange={e=>setErase(e.target.checked)}/>Eraser</label><button className="secondary" onClick={()=>restore(undo,redo)}>Undo</button><button className="secondary" onClick={()=>restore(redo,undo)}>Redo</button><button className="secondary" onClick={()=>{const c=maskRef.current;if(!c)return;snapshot();const m=c.getContext('2d');if(m){m.fillStyle='#000';m.fillRect(0,0,c.width,c.height);}exportMask();setStrokes(s=>s+1);}}>Clear mask</button></div></div>;
}

function ModelManagerPage() {
  const [entries]=useState<ModelEntry[]>(()=>getCatalog());
  const [status,setStatus]=useState<ModelStatus[]>([]);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [usage,setUsage]=useState('');
  const cancelRef=useRef<AbortController|null>(null);
  const refresh=()=>{void getStatus().then(setStatus).catch(()=>{});void storageUsage().then(u=>setUsage(u.ledgerBytes==null?'no model downloads recorded yet':`${(u.ledgerBytes/1048576).toFixed(1)} MB of model downloads recorded${u.quotaBytes?` (device quota ${(u.quotaBytes/1073741824).toFixed(1)} GB)`:''}`)).catch(()=>{});};
  useEffect(refresh,[]);
  const stateFor=(id:string)=>status.find(s=>s.id===id);
  return <><div className="category-heading"><a href="/">All tools <span>/</span></a><h1>Model manager<span style={{color:'#6a5aa8'}}>.</span></h1><p>Every model downloads explicitly, shows its size, and runs offline once cached. Nothing downloads on first visit. {usage&&<>Currently using {usage}.</>}</p></div><div className="tool-list">{entries.map(m=>{
    const st=stateFor(m.id);
    return <div key={m.id} style={{background:'#fff',padding:'20px',borderRadius:'12px',boxShadow:'0 4px 12px rgba(0,0,0,0.05)'}}><h3 style={{margin:'0 0 8px'}}>{m.id}</h3><p className="small">Version {m.version} · {m.license} · ~{m.downloadSizeMB} MB download · ~{m.memoryEstimateMB} MB memory · {m.runtime}</p><p className="small">Tasks: {m.tasks.join(', ')}</p><p className="small">Status: {busy===m.id?'working…':st?`${st.state} (${st.cachedAssets}/${st.totalAssets} assets)${st.bytes?` · ${(st.bytes/1048576).toFixed(1)} MB recorded`:''}`:'checking…'}</p><div style={{display:'flex',gap:'10px',marginTop:'10px'}}>{busy===m.id?<button className="secondary" onClick={()=>{cancelRef.current?.abort();}}>Cancel download</button>:<button className="secondary" disabled={!!busy} onClick={()=>{const ctrl=new AbortController();cancelRef.current=ctrl;setBusy(m.id);setError('');void ensureDownload(m,{signal:ctrl.signal}).then(()=>{setBusy('');cancelRef.current=null;refresh();}).catch(e=>{setBusy('');cancelRef.current=null;setError(e instanceof Error?e.message:'Download failed.');});}}>Download</button>}<button className="text-button" disabled={!!busy} onClick={()=>{setBusy(m.id);setError('');void deleteModel(m.id).then(()=>{setBusy('');refresh();}).catch(e=>{setBusy('');setError(e instanceof Error?e.message:'Delete failed.');});}}>Delete</button></div></div>;
  })}</div>{error&&<p role="alert" className="error">{error}</p>}<Privacy/><p className="small">Integrity is verified against the versioned manifest where sizes are known. Deleting a model only removes cached bytes - your files and projects are untouched. Cancellation releases model resources immediately.</p></>;
}

function FeedbackPage() {
  const [summary,setSummary]=useState<DiagnosticSummary|null>(null);
  const [copied,setCopied]=useState(false);
  useEffect(()=>{void buildDiagnosticSummary().then(setSummary).catch(()=>{});},[]);
  const text=summary?JSON.stringify(summary,null,2):'Collecting local diagnostics…';
  return <><div className="category-heading"><a href="/">Home <span>/</span></a><h1>Feedback<span style={{color:'#8b84d4'}}>.</span></h1><p>Nothing is sent automatically. Review the diagnostic summary below, copy it, and choose what to share. Files, filenames and extracted content are never attached.</p></div><div className="tool-list"><div style={{background:'#fff',padding:'2rem',borderRadius:'12px',maxWidth:'800px',margin:'0 auto'}}><h2>Local diagnostic summary</h2><pre style={{whiteSpace:'pre-wrap',fontSize:'12px',background:'#f4f6ee',padding:'16px',borderRadius:'8px'}}>{text}</pre><div style={{display:'flex',gap:'12px',marginTop:'12px'}}><button className="primary" disabled={!summary} onClick={()=>{void navigator.clipboard.writeText(text).then(()=>setCopied(true)).catch(()=>{});}}>{copied?'Copied':'Copy summary'}</button></div><p className="small">Please reproduce issues with the sample fixtures where possible. External reports are only sent when you explicitly send them.</p></div></div></>;
}

function GuidePage() {
  return <><div className="category-heading"><a href="/">Home <span>/</span></a><h1>User guide<span style={{color:'#597d3c'}}>.</span></h1><p>Local processing, offline packs, limits and honest distinctions. The full guide lives in docs/USER_GUIDE.md.</p></div><div className="tool-list"><div style={{background:'#fff',padding:'2rem',borderRadius:'12px',maxWidth:'800px',margin:'0 auto',textAlign:'left'}}><h2>How OhMyFiles works</h2><ul><li>Files are read into browser memory and processed in a dedicated Web Worker. Nothing is uploaded.</li><li>Download engine packs once from Offline Status, then work without a connection.</li><li>Models (transcription, background removal) download explicitly when you first use the tool.</li><li>Cancel any job safely - your originals are untouched and partial state is cleaned up.</li><li>History is opt-in and stored locally; clear it any time.</li></ul><h2 style={{marginTop:'1.5rem'}}>Honest distinctions</h2><ul><li>Crop hides; redaction (rasterized) removes. Use Redact for sanitization.</li><li>A visual signature is not a cryptographic signature.</li><li>Stream copy is instant but limited; transcode is slower and universal.</li><li>Text extraction reads embedded text; OCR reads pixels. They are different tools.</li><li>Metadata stripping covers standard tags - verify sensitive files before sharing.</li><li>Upscaling infers pixels; object fill reconstructs. Neither recovers the original.</li></ul><h2 style={{marginTop:'1.5rem'}}>Limits</h2><ul><li>Images 256 MB, PDFs 150 MB, documents/archives/text/dev 100 MB, media 1024 MB per job.</li><li>Archives: 1000 entries, 500 MB total, 100x ratio cap; traversal paths refused; 7z/RAR unsupported.</li><li>Files over 128 MB need native codecs; large jobs are faster on desktop.</li></ul></div></div></>;
}
createRoot(document.getElementById('root')!).render(<App/>);
