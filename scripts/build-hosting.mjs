import { copyFile, lstat, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = resolve(root, 'dist');
const site = join(dist, 'hosting');
const files = [
  'index.html', 'Alchimie Platform v2.dc.html', 'Alchimie Offerings.dc.html',
  'Alchimie Journey App.dc.html', 'Alchimie Account.dc.html',
  'support.js', 'sw.js', 'venues.js', 'alchimie-i18n.js', 'alchimie-offers.js',
  'alchimie-submissions.js', 'manifest.webmanifest', 'bwswimwoman00-mu18absj-jwc9.jpg',
];
const images = [
  'alchimie-hero.jpg', 'alchimie-cover.jpg', 'hero-sand.jpg',
  'alchimie-3c-wordmark-cream.png', 'alchimie-3c-wordmark-mauve.png',
  'alchimie-wordmark.png', 'alchimie-monogram-black.png', 'alchimie-monogram-cream.png',
  'icon-180.png', 'icon-192.png', 'icon-512.png',
  'founder-480.webp', 'founder-800.webp', 'founder-1200.webp', 'founder-1600.webp',
  'retreat-480.webp', 'retreat-800.webp', 'retreat-1200.webp',
  'travel-480.webp', 'travel-800.webp', 'travel-1200.webp',
];

function isPublicKey(key) {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return true;
  const parts = key.split('.');
  if (parts.length !== 3) return false;
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url')).role === 'anon';
  } catch {
    return false;
  }
}

function publicConfig() {
  const url = process.env.SUPABASE_URL?.trim();
  const key = (process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY)?.trim();
  if (!url && !key && !process.argv.includes('--require-config')) {
    return { supabaseUrl: '', supabaseKey: '' };
  }
  if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY for a connected site.');
  if (!isPublicKey(key)) throw new Error('Use a publishable Supabase key or a legacy JWT with role anon.');
  const project = new URL(url);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(project.hostname);
  if (!(project.protocol === 'https:' || (local && project.protocol === 'http:')) ||
      project.username || project.password || project.search || project.hash || project.pathname !== '/') {
    throw new Error('SUPABASE_URL must be an HTTPS project origin, or an HTTP loopback origin for local development.');
  }
  return { supabaseUrl: project.origin, supabaseKey: key };
}

const config = publicConfig();
await mkdir(dist, { recursive: true });
const staging = await mkdtemp(join(dist, 'hosting-'));
try {
  for (const relative of [...files, ...images.map(name => join('assets', name))]) {
    const source = join(root, relative);
    if (!(await lstat(source)).isFile()) throw new Error('Expected a regular public file at ' + relative);
    const target = join(staging, relative);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(source, target);
  }
  await writeFile(join(staging, 'alchimie-config.js'), 'window.AlchimieConfig = ' + JSON.stringify(config) + ';\n');
  await rm(site, { recursive: true, force: true });
  await rename(staging, site);
} finally {
  await rm(staging, { recursive: true, force: true });
}
console.log('Built dist/hosting with ' + (config.supabaseUrl ? 'Supabase configured.' : 'offline preview settings.'));
