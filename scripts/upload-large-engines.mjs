// Uploads every dist file above the Workers asset limit to the R2 bucket bound as ENGINES.
// Usage: node scripts/upload-large-engines.mjs [--local]
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { findLargeAssets, DIST_DIR } from './large-assets.mjs';

export const BUCKET = 'ohmyfiles-engines';
const types = { '.wasm': 'application/wasm', '.onnx': 'application/octet-stream', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.gz': 'application/gzip' };
const target = process.argv.includes('--local') ? '--local' : '--remote';

const large = await findLargeAssets();
if (!large.length) console.log('No dist files exceed 25 MiB; nothing to upload.');
for (const file of large) {
  const key = file.path.slice(1);
  const contentType = types[path.extname(key)] || 'application/octet-stream';
  console.log(`Uploading ${key} (${(file.size / 1048576).toFixed(1)} MiB) to ${BUCKET} ${target}`);
  const result = spawnSync('npx', ['wrangler', 'r2', 'object', 'put', `${BUCKET}/${key}`, '--file', path.join(DIST_DIR, key), '--content-type', contentType, '--cache-control', 'public, max-age=86400', target], { stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
