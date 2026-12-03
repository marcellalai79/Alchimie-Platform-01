import { copyFile, lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildJournal } from './hosting/journal.mjs';
import { syncPublishedMedia } from './hosting/media.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = resolve(root, 'dist');
const files = [
  'index.html', 'Alchimie Offerings.dc.html', 'alchimie-catalog.js',
  'catalog/index.html', 'catalog/catalog.js', 'catalog/catalog.css',
  'Alchimie Earth to Heart.dc.html',
  'sw.js', 'alchimie-offers.js',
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

function bookAmazonUrl() {
  const value = process.env.BOOK_AMAZON_URL?.trim();
  if (!value) return '';
  const url = new URL(value);
  const marketplace = /^(?:www\.)?amazon\.(?:com|it|es|fr|de|nl|se|pl|be|com\.be|ie|co\.uk|ca|com\.au|co\.jp|in|com\.mx|com\.br|ae|sa|sg|com\.tr|co\.za)$/;
  const book = /\/(?:dp|gp\/product|gp\/aw\/d)\/[A-Z0-9]{10}(?:\/|$)/i;
  if (url.protocol !== 'https:' || !marketplace.test(url.hostname) || !book.test(url.pathname) ||
      url.username || url.password || url.port) {
    throw new Error('BOOK_AMAZON_URL must be an HTTPS Amazon product page for the official book edition.');
  }
  return url.href;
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

async function copyAsset(staging, relative, source = relative) {
  const path = join(root, source);
  if (!(await lstat(path)).isFile()) throw new Error('Expected a regular public file at ' + source);
  const target = join(staging, relative);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(path, target);
}

async function buildPublic(staging, config) {
  for (const relative of [...files, ...images.map(name => join('assets', name))]) {
    await copyAsset(staging, relative);
  }
  // Keep bookmarked and shared platform URLs functional from the same homepage source.
  await copyFile(join(staging, 'index.html'), join(staging, 'Alchimie Platform v2.dc.html'));
  for (const legacyPage of ['Alchimie Journey App.dc.html', 'Alchimie Account.dc.html']) {
    await copyFile(join(root, 'scripts', 'hosting', 'phase-one-entry.html'), join(staging, legacyPage));
  }
  await buildJournal(staging);
  if (process.argv.includes('--sync-media')) {
    const { revision, files } = await syncPublishedMedia(staging, config);
    const state = { release: process.env.GITHUB_SHA || null, revision };
    await writeFile(join(staging, 'media-release.json'), JSON.stringify(state) + '\n');
    console.log('Prepared ' + files.length + ' images from web-media.');
  }

  // DC uses the existing React globals when they are already loaded. Serve them in
  // its startup script so the browser can mount with one same-origin request.
  const vendor = join(root, 'vendor', 'react-18.3.1');
  const [license, react, reactDom, runtime] = await Promise.all([
    readFile(join(vendor, 'LICENSE'), 'utf8'),
    readFile(join(vendor, 'react.production.min.js'), 'utf8'),
    readFile(join(vendor, 'react-dom.production.min.js'), 'utf8'),
    readFile(join(root, 'support.js'), 'utf8'),
  ]);
  const client = `/*! React and React DOM 18.3.1\n${license}*/\n${react}\n;${reactDom}\n;(() => {\n${runtime}\n})();\n`;
  await writeFile(join(staging, 'support.js'), client);
}

async function buildAdmin(staging) {
  for (const file of ['index.html', 'styles.css', 'app.js', 'api.js', 'i18n.js']) {
    await copyAsset(staging, file, join('admin', file));
  }
  await copyAsset(staging, 'assets/alchimie-3c-wordmark-mauve.png');
  await copyAsset(staging, 'alchimie-offers.js');
}

const config = publicConfig();
await mkdir(dist, { recursive: true });
for (const [site, build, siteConfig] of [
  ['hosting', buildPublic, { ...config, bookAmazonUrl: bookAmazonUrl() }],
  ['admin', buildAdmin, config],
]) {
  if ((site === 'hosting' && process.argv.includes('--admin')) ||
      (site === 'admin' && process.argv.includes('--public'))) continue;
  const staging = await mkdtemp(join(dist, site + '-'));
  try {
    await build(staging, siteConfig);
    await writeFile(join(staging, 'alchimie-config.js'), 'window.AlchimieConfig = ' + JSON.stringify(siteConfig) + ';\n');
    const destination = join(dist, site);
    await rm(destination, { recursive: true, force: true });
    await rename(staging, destination);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  console.log('Built dist/' + site + (config.supabaseUrl ? ' with Supabase configured.' : ' for offline preview.'));
}
