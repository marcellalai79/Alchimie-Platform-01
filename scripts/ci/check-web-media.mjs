import { appendFile } from 'node:fs/promises';
import { getPublishedMediaRevision } from '../hosting/media.mjs';

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY;
if (!supabaseUrl || !supabaseKey) throw new Error('Missing public Supabase configuration');

const revision = await getPublishedMediaRevision({ supabaseUrl, supabaseKey });
const url = new URL('https://alchimie-platform-01.web.app/media-release.json');
url.searchParams.set('check', process.env.GITHUB_RUN_ID || String(Date.now()));
const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20000) });
if (!response.ok && response.status !== 404) throw new Error('Firebase returned HTTP ' + response.status);
const live = response.ok ? await response.json() : null;
const changed = live?.revision !== revision;

console.log(changed ? 'Storage has unpublished media changes.' : 'Firebase already serves the current media revision.');
if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, 'changed=' + changed + '\n');
