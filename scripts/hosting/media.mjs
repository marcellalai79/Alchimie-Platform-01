import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';

const bucket = 'web-media';
const pageSize = 100;
const maxBytes = 5 * 1024 * 1024;
const imageTypes = new Map([
  ['.jpeg', 'image/jpeg'], ['.jpg', 'image/jpeg'], ['.png', 'image/png'], ['.webp', 'image/webp'],
]);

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

async function listImages({ supabaseUrl, supabaseKey }) {
  const url = new URL('/storage/v1/object/list/' + bucket, supabaseUrl);
  const folders = [''];
  const images = [];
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
        const type = imageTypes.get(extname(path).toLowerCase());
        if (!type || typeof row.id !== 'string' || !row.id || type !== row.metadata?.mimetype) {
          throw new Error('Unsupported or inconsistent Storage image type: ' + path);
        }
        const size = row.metadata.size;
        if (!Number.isSafeInteger(size) || size <= 0 || size > maxBytes) throw new Error('Invalid Storage image size: ' + path);
        images.push({
          path, type, size, id: row.id, updatedAt: row.updated_at ?? null,
          etag: row.metadata.eTag ?? null, version: row.version ?? null,
        });
      }
      if (page.length < pageSize) break;
    }
  }
  return images.sort((left, right) => left.path < right.path ? -1 : left.path > right.path ? 1 : 0);
}

function revision(images) {
  return createHash('sha256').update(JSON.stringify(images)).digest('hex');
}

// Scheduled checks only list metadata, so unchanged photographs do not consume download bandwidth.
export async function getPublishedMediaRevision(config) {
  return revision(await listImages(config));
}

function matchesImageSignature(bytes, type) {
  if (type === 'image/jpeg') return bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  if (type === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
  return bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
}

async function downloadImage({ path, type, size, etag, version, updatedAt, id }, supabaseUrl) {
  const encoded = path.split('/').map(encodeURIComponent).join('/');
  const url = new URL('/storage/v1/object/public/' + bucket + '/' + encoded, supabaseUrl);
  // Key the CDN request by the source revision, including when a Studio upload overwrites a name.
  url.searchParams.set('v', version || updatedAt || etag || id);
  const response = await storageRequest(url);
  const receivedTag = response.headers.get('etag');
  if (etag && receivedTag && etag.replace(/^W\//, '') !== receivedTag.replace(/^W\//, '')) {
    throw new Error('Storage image changed during download: ' + path);
  }
  if (response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== type) {
    throw new Error('Unexpected image Content-Type: ' + path);
  }
  const chunks = [];
  let received = 0;
  for await (const chunk of response.body) {
    received += chunk.length;
    if (received > size) throw new Error('Storage image exceeded its listed size: ' + path);
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks, received);
  if (received !== size || !matchesImageSignature(bytes, type)) throw new Error('Invalid Storage image: ' + path);
  return bytes;
}

// The caller publishes this fresh staging directory only after every download succeeds.
export async function syncPublishedMedia(staging, config) {
  const images = await listImages(config);
  const directory = join(staging, 'media');
  await mkdir(directory);
  const files = [];
  for (const image of images) {
    const bytes = await downloadImage(image, config.supabaseUrl);
    const destination = join(directory, image.path);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, bytes, { flag: 'wx' });
    files.push({ path: image.path, sha256: createHash('sha256').update(bytes).digest('hex') });
  }
  const sourceRevision = revision(images);
  if (sourceRevision !== await getPublishedMediaRevision(config)) {
    throw new Error('Storage listing changed during the build. Retry the publication.');
  }
  return { version: 1, revision: sourceRevision, files };
}
