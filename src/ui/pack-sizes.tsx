// Download sizes shown in the app. Every number comes from the build manifest (/offline-pack.json) at run time,
// so the text cannot drift from the files that are really served.
import { useEffect, useState } from 'react';
import { getPack } from '../offline/engine-cache';
import { modelFor, pendingDownload, type PendingDownload } from '../ai/model-manager';
import './pack-sizes.css';

export const megabytes = (bytes: number) => `${(bytes / 1024 ** 2).toFixed(1)} MB`;

/** The size of one offline pack group, for use inside a sentence. Says so while it loads or when it cannot be read. */
export function PackSize({ group }: { group: string }) {
  const [text, setText] = useState('checking the size');
  useEffect(() => {
    let live = true;
    getPack().then(pack => { const bytes = pack.groups[group]?.bytes; if (live) setText(bytes ? megabytes(bytes) : 'size not available'); }).catch(() => { if (live) setText('size not available'); });
    return () => { live = false; };
  }, [group]);
  return <span className="pack-size" data-group={group}>{text}</span>;
}

/**
 * Shown next to the run button of a tool that needs a model. Before the first run it says what pressing the button
 * will download and how big it is. Once the files are on the device it says that nothing will be downloaded.
 */
export function ModelDownloadNote({ toolId, toolName, language, online }: { toolId: string; toolName: string; language?: string; online: boolean }) {
  const needsModel = modelFor(toolId) !== null;
  const [pending, setPending] = useState<PendingDownload | null | 'checking' | 'unknown'>('checking');
  useEffect(() => {
    if (!needsModel) return;
    let live = true;
    pendingDownload(toolId, { language }).then(value => { if (live) setPending(value); }).catch(() => { if (live) setPending('unknown'); });
    return () => { live = false; };
  }, [toolId, language, needsModel]);
  if (!needsModel || pending === null) return null;
  if (pending === 'checking') return <p className="model-download-note" data-state="checking" role="status">Checking whether this tool's model is already on this device.</p>;
  if (pending === 'unknown') return <p className="model-download-note" data-state="download" role="status"><strong>One-time download</strong>The first time you press {toolName}, a model is downloaded and kept on this device. Its size could not be checked right now. Your file is never uploaded.</p>;
  const label = pending.entry.downloadLabel;
  if (pending.bytes === 0) return <p className="model-download-note" data-state="ready" role="status">Nothing to download: {label} is already on this device.</p>;
  if (!online) return <p className="model-download-note" data-state="blocked" role="status"><strong>Needs a {megabytes(pending.bytes)} download first</strong>You are offline, and {label} is not on this device yet. Go online once to download it.</p>;
  return <p className="model-download-note" data-state="download" role="status"><strong>One-time download: {megabytes(pending.bytes)}</strong>Pressing {toolName} first downloads {label}, then keeps it on this device. Later runs need no download and work offline. Your file is never uploaded.</p>;
}
