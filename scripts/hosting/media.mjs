import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { formatForPath, matchesMediaSignature } from '../../apps/admin/media-formats.mjs';

const bucket = 'web-media';
const pageSize = 100;
async function storageRequest(url, options = {}) {
  const response = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`Storage returned HTTP ${response.status} for ${url.pathname}`);
  return response;
}

function checkSegment(name) {
  // Firebase ignores dotfiles. Reject separators, invisible controls and ambiguous URL escapes.
  if (typeof name !== 'string' || !name || name.startsWith('.') || /[/\\\p{Cc}\p{Cf}]|%[\da-f]{2}/iu.test(name)) {
    throw new Error('Storage returned an unsafe path segment in ' + bucket);
  }
}

async function listMedia({ supabaseUrl, supabaseKey }) {
  const url = new URL('/storage/v1/object/list/' + bucket, supabaseUrl);
  const folders = [''];
  const objects = [];
  const seen = new Set();
  for (const prefix of folders) {
    for (let offset = 0; ; offset += pageSize) {
      const response = await storageRequest(url, {
        method: 'POST', headers: { apikey: supabaseKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefix, limit: pageSize, offset, sortBy: { column: 'name', order: 'asc' } }),
      });
      const page = await response.json();
      if (!Array.isArray(page) || page.length > pageSize) throw new Error('Invalid Storage list response');
      for (const row of page) {
        if (row?.name === '.emptyFolderPlaceholder' && row.id) continue;
        checkSegment(row?.name);
        const path = prefix ? prefix + '/' + row.name : row.name;
        if (seen.has(path)) throw new Error('Storage listing changed during pagination: ' + path);
        seen.add(path);
        if (row.id === null && row.metadata === null) {
          folders.push(path);
          continue;
        }
        const format = formatForPath(path);
        const type = format?.mime;
        if (!type || typeof row.id !== 'string' || !row.id || type !== row.metadata?.mimetype) {
          throw new Error('Unsupported or inconsistent Storage media type: ' + path);
        }
        const size = row.metadata.size;
        if (!Number.isSafeInteger(size) || size <= 0 || size > format.maxBytes) throw new Error('Invalid Storage media size: ' + path);
        objects.push({
          path, type, size, id: row.id, updatedAt: row.updated_at ?? null,
          etag: row.metadata.eTag ?? null, version: row.version ?? null,
        });
      }
      if (page.length < pageSize) break;
    }
  }
  return objects.sort((left, right) => left.path < right.path ? -1 : left.path > right.path ? 1 : 0);
}

function revision(objects) {
  return createHash('sha256').update(JSON.stringify(objects)).digest('hex');
}

// Scheduled checks only list metadata, so unchanged media do not consume download bandwidth.
export async function getPublishedMediaRevision(config) {
  return revision(await listMedia(config));
}

async function downloadMedia({ path, type, size, etag, version, updatedAt, id }, supabaseUrl) {
  const encoded = path.split('/').map(encodeURIComponent).join('/');
  const url = new URL('/storage/v1/object/public/' + bucket + '/' + encoded, supabaseUrl);
  // Key the CDN request by the source revision, including when a Studio upload overwrites a name.
  url.searchParams.set('v', version || updatedAt || etag || id);
  const response = await storageRequest(url);
  const receivedTag = response.headers.get('etag');
  if (etag && receivedTag && etag.replace(/^W\//, '') !== receivedTag.replace(/^W\//, '')) {
    throw new Error('Storage media changed during download: ' + path);
  }
  if (response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== type) {
    throw new Error('Unexpected media Content-Type: ' + path);
  }
  const chunks = [];
  let received = 0;
  for await (const chunk of response.body) {
    received += chunk.length;
    if (received > size) throw new Error('Storage media exceeded its listed size: ' + path);
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks, received);
  if (received !== size || !matchesMediaSignature(bytes, type)) throw new Error('Invalid Storage media: ' + path);
  return bytes;
}

// The caller publishes this fresh staging directory only after every download succeeds.
export async function syncPublishedMedia(staging, config) {
  const objects = await listMedia(config);
  const directory = join(staging, 'media');
  await mkdir(directory);
  const files = [];
  for (const object of objects) {
    const bytes = await downloadMedia(object, config.supabaseUrl);
    const destination = join(directory, object.path);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, bytes, { flag: 'wx' });
    files.push({ path: object.path, sha256: createHash('sha256').update(bytes).digest('hex') });
  }
  const sourceRevision = revision(objects);
  if (sourceRevision !== await getPublishedMediaRevision(config)) {
    throw new Error('Storage listing changed during the build. Retry the publication.');
  }
  return { version: 1, revision: sourceRevision, files };
}
