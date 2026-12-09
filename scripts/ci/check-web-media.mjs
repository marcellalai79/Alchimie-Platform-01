import { appendFile, readFile } from 'node:fs/promises';
import { readPublishedContent } from '../hosting/cms-content.mjs';
import { getPublishedMediaRevision } from '../hosting/media.mjs';

const { maintenance } = JSON.parse(await readFile(new URL('../../site-visibility.json', import.meta.url), 'utf8'));
if (typeof maintenance !== 'boolean') throw new Error('Invalid site visibility');
const url = new URL('https://alchimie-platform-01.web.app/media-release.json');
url.searchParams.set('check', process.env.GITHUB_RUN_ID || String(Date.now()));
const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20000) });
if (!response.ok && response.status !== 404) throw new Error('Firebase returned HTTP ' + response.status);
const live = response.ok ? await response.json() : null;
let changed;
if (maintenance) {
  changed = live?.maintenance !== true;
  console.log(changed ? 'The maintenance page is awaiting publication.' : 'Firebase is serving the maintenance page.');
} else {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabaseKey) throw new Error('Missing public Supabase configuration');
  const config = { supabaseUrl, supabaseKey };
  const [revision, { contentRevision }] = await Promise.all([
    getPublishedMediaRevision(config), readPublishedContent(config)
  ]);
  changed = live?.maintenance === true || live?.revision !== revision || live?.contentRevision !== contentRevision;
  console.log(changed ? 'The editorial site is awaiting publication.' : 'Firebase already serves the current content and media revisions.');
}

if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, 'changed=' + changed + '\n');
