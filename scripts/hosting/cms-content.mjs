import { readFile } from 'node:fs/promises';
import { siteSettingsIssue } from '../../supabase/functions/_shared/site-settings.mjs';
import { legalDocumentIssue } from '../../supabase/functions/_shared/legal-content.mjs';
import { contentDigest } from '../../apps/admin/cms/book-revision.mjs';

const seedFile = new URL('../../supabase/migrations/20261203000006_cms_initial_content.sql', import.meta.url);
const singletonKinds = ['home', 'offers', 'book'];
const kinds = new Set([...singletonKinds, 'offer', 'article', 'page', 'page_redirect', 'legal', 'site_settings']);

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

async function snapshot(entries) {
  if (!Array.isArray(entries)) throw new Error('Invalid public CMS snapshot');
  const stored = new Map();
  const cmsVersions = {};
  for (const entry of entries) {
    if (!isObject(entry) || !kinds.has(entry.kind) || typeof entry.item_key !== 'string' ||
        !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.item_key) || entry.item_key.length > 96 ||
        !isObject(entry.document) || !isObject(entry.document.en) || !isObject(entry.document.it)) {
      throw new Error('Invalid entry in the public CMS snapshot');
    }
    const { kind, item_key, document } = entry;
    if (singletonKinds.includes(kind) && item_key !== kind) throw new Error('Unexpected CMS page identifier');
    if (kind === 'site_settings' && (item_key !== 'global' || siteSettingsIssue(document))) throw new Error('Invalid published website settings');
    if (kind === 'legal' && (item_key !== 'legal' || legalDocumentIssue(document))) throw new Error('Invalid published legal content');
    const key = kind + '/' + item_key;
    if (stored.has(key)) throw new Error('Duplicate CMS entry: ' + key);
    if (kind !== 'page_redirect' && entry.version !== undefined) {
      if (!Number.isSafeInteger(entry.version) || entry.version < 1) throw new Error('Invalid public CMS edition: ' + key);
      cmsVersions[key] = entry.version;
    }
    stored.set(key, { kind, item_key, document });
  }
  for (const kind of singletonKinds) {
    if (!stored.has(kind + '/' + kind)) throw new Error('Missing published CMS page: ' + kind);
  }

  const sorted = [...stored.keys()].sort().map(key => stored.get(key));
  const versionCount = Object.keys(cmsVersions).length;
  if (versionCount && versionCount !== sorted.filter(row => row.kind !== 'page_redirect').length) {
    throw new Error('Incomplete public CMS edition index');
  }
  const [contentRevision, bookRevision] = await Promise.all([
    contentDigest(versionCount ? { entries: sorted, cmsVersions } : sorted), contentDigest(stored.get('book/book').document)
  ]);
  return { entries: sorted, contentRevision, bookRevision, cmsVersions: versionCount ? cmsVersions : undefined };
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
