import React, { useEffect, useRef, useState } from 'react';
import { deleteModel, ensureDownload, getCatalog, getStatus, type ModelEntry, type ModelStatus } from '../ai/model-manager';
import { tools } from '../tools/registry';
import './model-manager-page.css';

const mb = (bytes: number) => `${(bytes / 1048576).toFixed(1)} MB`;
const toolLinks = (ids: string[]) => ids.map(id => tools.find(t => t.id === id)).filter(t => !!t).map((t, i) => <React.Fragment key={t.id}>{i > 0 && ', '}<a href={'/' + t.slug}>{t.name}</a></React.Fragment>);
/** Local AI tools that run on plain code shipped with the app, so they have nothing to download. */
const NO_MODEL_TOOLS = ['ai-upscale', 'ai-object-remove', 'ai-doc-search', 'ai-doc-summarize', 'ai-doc-classify'];

export function ModelManagerPage({ online }: { online: boolean }) {
  const [entries] = useState<ModelEntry[]>(() => getCatalog());
  const [status, setStatus] = useState<ModelStatus[] | null>(null);
  const [busy, setBusy] = useState<{ id: string; action: 'download' | 'delete'; done: number; total: number } | null>(null);
  const [error, setError] = useState('');
  const cancelRef = useRef<AbortController | null>(null);
  const refresh = () => getStatus().then(setStatus).catch(e => setError(e instanceof Error ? e.message : 'The model list could not be loaded.'));
  useEffect(() => { void refresh(); return () => cancelRef.current?.abort(); }, []);
  const download = (m: ModelEntry) => {
    const ctrl = new AbortController();
    cancelRef.current = ctrl;
    setError('');
    setBusy({ id: m.id, action: 'download', done: 0, total: 0 });
    void ensureDownload(m, { signal: ctrl.signal, onProgress: (done, total) => setBusy({ id: m.id, action: 'download', done, total }) })
      .catch(e => { if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : 'Download failed.'); })
      .then(refresh).then(() => { cancelRef.current = null; setBusy(null); });
  };
  const remove = (m: ModelEntry) => {
    setError('');
    setBusy({ id: m.id, action: 'delete', done: 0, total: 0 });
    void deleteModel(m.id).catch(e => setError(e instanceof Error ? e.message : 'Delete failed.')).then(refresh).then(() => setBusy(null));
  };
  const stored = status?.reduce((sum, s) => sum + s.cachedBytes, 0) ?? 0;
  return <>
    <div className="category-heading"><a href="/">All tools <span>/</span></a><h1>Model manager<span style={{ color: '#6a5aa8' }}>.</span></h1><p>Three tools need a model that is too big to load with the page. Download a model here to use its tool offline, or delete it to free space. Nothing downloads until you ask. <span role="status">{status ? (stored ? `Models on this device: ${mb(stored)}.` : 'No models on this device yet.') : 'Checking this device.'}</span></p></div>
    <div className="model-grid">{entries.map(m => {
      const st = status?.find(s => s.id === m.id);
      const working = busy?.id === m.id ? busy : null;
      const line = working?.action === 'download' ? (working.total ? `Downloading: ${working.done} of ${working.total} files` : 'Starting the download')
        : working?.action === 'delete' ? 'Deleting'
        : !st ? 'Checking'
        : st.state === 'cached' ? `Downloaded (${mb(st.cachedBytes)}). Ready offline.`
        : st.state === 'partial' ? `Partly downloaded: ${st.cachedAssets} of ${st.totalAssets} files (${mb(st.cachedBytes)}). Press Download to finish.`
        : st.state === 'missing' ? 'Not downloaded'
        : 'Not available in this build';
      return <section className="model-card" key={m.id} aria-label={m.name}>
        <h2>{m.name}</h2>
        <p>{m.description}</p>
        <dl>
          <div><dt>Used by</dt><dd>{toolLinks(m.tools)}</dd></div>
          <div><dt>Model</dt><dd>{m.model} <code>{m.id}</code></dd></div>
          <div><dt>Licence</dt><dd>{m.license}</dd></div>
          <div><dt>Download</dt><dd>{st?.totalBytes ? `${mb(st.totalBytes)} in ${st.totalAssets} files` : 'Checking'}</dd></div>
          <div><dt>Memory</dt><dd>About {m.memoryEstimateMB} MB while the tool runs</dd></div>
          <div><dt>Status</dt><dd className="model-status" data-state={working ? 'working' : st?.state ?? 'checking'}>{line}</dd></div>
        </dl>
        <div className="model-actions">
          {working?.action === 'download' ? <button className="secondary" onClick={() => cancelRef.current?.abort()}>Cancel download</button> : <button className="secondary" disabled={!!busy || !st || st.state === 'cached' || st.state === 'unknown' || !online} onClick={() => download(m)}>Download</button>}
          <button className="text-button" disabled={!!busy || !st?.cachedAssets} onClick={() => remove(m)}>Delete</button>
        </div>
      </section>;
    })}</div>
    {error && <p role="alert" className="error">{error}</p>}
    {!online && <p className="small">You are offline. Downloads start again when you are back online. Models already on this device keep working.</p>}
    <section className="model-notes">
      <h2>Tools that need no model</h2>
      <p>{toolLinks(NO_MODEL_TOOLS)} run on ordinary code that loads with the app. They work offline as soon as the app itself is saved for offline use, and they have nothing to download here.</p>
      <p>The PDF, audio and video engines are not models. Save them from Offline status at the top of the page.</p>
      <p>Using a tool that needs a model while you are online can already save some of the model's files, so a model can show as partly downloaded before you press anything here. Deleting a model only removes its downloaded files. Your own files are never touched. If the browser runs low on space it can remove downloaded models by itself.</p>
    </section>
  </>;
}
