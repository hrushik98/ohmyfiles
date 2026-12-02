// Cloudflare Workers static assets reject any single file larger than 25 MiB.
// Files above this limit are excluded from the asset upload and served from R2 instead.
import { readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ASSET_SIZE_LIMIT = 25 * 1024 * 1024;
export const DIST_DIR = 'dist';
export const LARGE_ASSETS_MANIFEST = 'worker/large-assets.json';

async function walk(dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await walk(full));
    else files.push(full);
  }
  return files;
}

/** Returns every file in dist larger than the asset limit, as URL paths ("/engines/...") with sizes. */
export async function findLargeAssets(dist = DIST_DIR) {
  const large = [];
  for (const file of await walk(dist)) {
    const { size } = await stat(file);
    if (size > ASSET_SIZE_LIMIT) large.push({ path: '/' + path.relative(dist, file).split(path.sep).join('/'), size });
  }
  return large.sort((a, b) => a.path.localeCompare(b.path));
}

/** Writes dist/.assetsignore and the worker manifest so large files go to R2 rather than the asset upload. */
export async function writeLargeAssetConfig(dist = DIST_DIR) {
  const large = await findLargeAssets(dist);
  const total = (await walk(dist)).length;
  await writeFile(path.join(dist, '.assetsignore'), large.map(file => file.path.slice(1)).join('\n') + '\n');
  await writeFile(LARGE_ASSETS_MANIFEST, JSON.stringify(large.map(file => file.path), null, 2) + '\n');
  return { large, total };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { large, total } = await writeLargeAssetConfig();
  console.log(`${large.length} of ${total} dist files exceed 25 MiB and will be served from R2:`);
  for (const file of large) console.log(`  ${file.path} (${(file.size / 1048576).toFixed(1)} MiB)`);
}
