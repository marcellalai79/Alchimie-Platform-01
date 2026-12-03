import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const seedFile = new URL('../../supabase/migrations/20261203000006_cms_initial_content.sql', import.meta.url);
const singletonKinds = ['home', 'offers', 'book'];
const kinds = new Set([...singletonKinds, 'offer', 'article']);

export function isPublicKey(key) {
  if (typeof key !== 'string') return false;
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return true;
  const parts = key.split('.');
  if (parts.length !== 3) return false;
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url')).role === 'anon';
  } catch {
    return false;
  }
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function snapshot(entries) {
  if (!Array.isArray(entries)) throw new Error('Invalid public CMS snapshot');
  const stored = new Map();
  for (const entry of entries) {
    if (!isObject(entry) || !kinds.has(entry.kind) || typeof entry.item_key !== 'string' ||
        !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.item_key) || entry.item_key.length > 96 ||
        !isObject(entry.document) || !isObject(entry.document.en) || !isObject(entry.document.it)) {
      throw new Error('Invalid entry in the public CMS snapshot');
    }
    const { kind, item_key, document } = entry;
    if (singletonKinds.includes(kind) && item_key !== kind) throw new Error('Unexpected CMS page identifier');
    const key = kind + '/' + item_key;
    if (stored.has(key)) throw new Error('Duplicate CMS entry: ' + key);
    stored.set(key, { kind, item_key, document });
  }
  for (const kind of singletonKinds) {
    if (!stored.has(kind + '/' + kind)) throw new Error('Missing published CMS page: ' + kind);
  }

  // PostgreSQL JSONB and the migration need not return object keys in the same order.
  // Sort those keys and the record identities; array order is meaningful editorial data.
  const sorted = [...stored.keys()].sort().map(key => stored.get(key));
  const canonical = JSON.stringify(sorted, (_key, value) =>
    isObject(value) ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value);
  return { entries: sorted, contentRevision: createHash('sha256').update(canonical).digest('hex') };
}

export async function readInitialContent() {
  const migration = await readFile(seedFile, 'utf8');
  const fragments = migration.split('$cms_seed$');
  if (fragments.length !== 3) throw new Error('Missing or ambiguous initial CMS snapshot in ' + seedFile.pathname);
  return snapshot(JSON.parse(fragments[1]));
}

export async function readPublishedContent({ supabaseUrl, supabaseKey }) {
  if (!supabaseUrl || !isPublicKey(supabaseKey)) throw new Error('Reading the CMS requires a public Supabase URL and publishable or anon key');
  const endpoint = new URL('/rest/v1/rpc/public_cms_content', supabaseUrl);
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname);
  if (endpoint.username || endpoint.password || (endpoint.protocol !== 'https:' && !(local && endpoint.protocol === 'http:'))) {
    throw new Error('Expected an HTTPS Supabase origin or local HTTP loopback origin');
  }
  const response = await fetch(endpoint, {
    method:'POST', headers:{ apikey:supabaseKey, 'Content-Type':'application/json' }, body:'{}',
    cache:'no-store', credentials:'omit', redirect:'error', signal:AbortSignal.timeout(30000)
  });
  if (!response.ok) throw new Error('The public CMS snapshot returned HTTP ' + response.status);
  return snapshot(await response.json());
}
