
export async function jobDirectory(id: string) {
 const root = await navigator.storage.getDirectory();
 const app = await root.getDirectoryHandle('ohmyfiles', { create: true });
 const jobs = await app.getDirectoryHandle('jobs', { create: true });
 return jobs.getDirectoryHandle(id, { create: true });
}

export async function cleanupJob(id: string) { 
  try { 
    const root = await navigator.storage.getDirectory(); 
    const app = await root.getDirectoryHandle('ohmyfiles'); 
    const jobs = await app.getDirectoryHandle('jobs'); 
    await jobs.removeEntry(id, { recursive: true }); 
  } catch { /* OPFS not supported or entry not found */ } 
}

export async function cleanupAbandoned() { 
  try { 
    const root = await navigator.storage.getDirectory(); 
    const app = await root.getDirectoryHandle('ohmyfiles'); 
    const jobs = await app.getDirectoryHandle('jobs'); 
    for await (const [name] of (jobs as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) { 
      // Check if job is actively locked
      if (navigator.locks && navigator.locks.query) {
        const state = await navigator.locks.query();
        const active = state.held?.find(l => l.name === 'job-' + name);
        if (active) continue; // locked by another tab
      }
      
      const created = Number(name.split('-')[0]); 
      if (created && Date.now() - created > 24 * 60 * 60 * 1000) {
        await jobs.removeEntry(name, { recursive: true }); 
      }
    } 
  } catch { /* No scratch files yet. */ } 
}

export async function checkStorage(bytes: number) { 
  if (!navigator.storage?.estimate) return; 
  const estimate = await navigator.storage.estimate(); 
  if (estimate.quota && estimate.quota - (estimate.usage || 0) < bytes * 3) {
    throw new Error('INSUFFICIENT_STORAGE: Free some browser storage or choose a smaller file.'); 
  }
}
