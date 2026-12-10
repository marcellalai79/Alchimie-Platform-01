import { copyFile, lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildNavigation } from '../apps/web/navigation/navigation.mjs';
import { buildAdminHelp } from './hosting/admin-help.mjs';
import { isPublicKey, readInitialContent, readPublishedContent } from './hosting/cms-content.mjs';
import { resolveSiteSettings, safeBookAmazonUrl, siteSettingsGroups } from '../supabase/functions/_shared/site-settings.mjs';
import { localizeCatalogueHtml } from '../apps/web/catalog/render.mjs';
import { buildCmsPages, html, photo } from './hosting/cms-pages.mjs';
import { buildJournal } from '../apps/web/journal/render.mjs';
import { buildEditorialPages } from '../apps/web/pages/render.mjs';
import { buildLegal } from '../apps/web/legal/render.mjs';
import { analyticsClient, readLegalDefaults } from '../apps/web/legal/defaults.mjs';
import { landingPage, publishedSections } from './hosting/public-sections.mjs';
import { hasNativeSection } from '../supabase/functions/_shared/template-sections.mjs';
import { syncPublishedMedia } from './hosting/media.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = resolve(root, 'dist');
const web = 'apps/web';
const admin = 'apps/admin';
const originalOffers = 'apps/admin/inbox/alchimie-offers.js';
const sharedAssets = [
  'alchimie-3c-wordmark-mauve.png', 'fonts/editorial.css',
  'fonts/bodoni-moda-latin.woff2', 'fonts/bodoni-moda-italic-latin.woff2', 'fonts/bodoni-moda-OFL.txt',
  'fonts/libre-caslon-text-latin.woff2', 'fonts/libre-caslon-text-italic-latin.woff2', 'fonts/libre-caslon-text-OFL.txt',
  'fonts/jost-latin.woff2', 'fonts/jost-OFL.txt',
  'fonts/hanken-grotesk-latin.woff2', 'fonts/hanken-grotesk-OFL.txt',
];

// Only these browser files are deployed. Generators, migrations and worker code stay on the build host.
const webFiles = {
  'index.html': 'home/index.html',
  'offers/index.html': 'offers/index.html',
  'book/index.html': 'book/index.html',
  'catalog/index.html': 'catalog/index.html',
  'catalog/catalog.js': 'catalog/catalog.js',
  'alchimie-catalog.js': 'catalog/alchimie-catalog.js',
  'alchimie-submissions.js': 'forms/alchimie-submissions.js',
  'request-modules.js': 'forms/request-modules.js',
  'site-nav.js': 'navigation/site-nav.js',
  'analytics/analytics.css': 'analytics/analytics.css',
  'analytics/frame.html': 'analytics/frame.html',
  'analytics/actions.js': 'analytics/actions.js',
  'legacy-route.js': 'navigation/legacy-route.js',
  'sw.js': 'pwa/sw.js',
  'manifest.webmanifest': 'pwa/manifest.webmanifest',
  'bwswimwoman00-mu18absj-jwc9.jpg': 'assets/travel.jpg',
};
const seedPhotos = [
  'alchimie-hero.jpg', 'hero-sand.jpg',
  'founder-480.webp', 'founder-800.webp', 'founder-1200.webp', 'founder-1600.webp',
  'retreat-480.webp', 'retreat-800.webp', 'retreat-1200.webp',
  'travel-480.webp', 'travel-800.webp', 'travel-1200.webp',
];
const resortExamples = [
  'cala-di-ginepro', 'casa-della-nebbia', 'corte-della-creta', 'padiglione-delle-piogge',
  'isola-delle-maree', 'radura-di-resina', 'loggia-dei-limoni', 'casa-del-basalto',
  'tenda-della-duna', 'terrazza-del-te', 'casa-delle-mangrovie', 'chiostro-della-fonte',
];
const webAssets = [
  ...seedPhotos, 'alchimie-cover.jpg', 'alchimie-3c-wordmark-cream.png',
  'alchimie-wordmark.png', 'alchimie-monogram-black.png', 'alchimie-monogram-cream.png',
  'icon-180.png', 'icon-192.png', 'icon-512.png',
  ...resortExamples.flatMap(name => ['wellness-atlas/' + name + '.webp', 'wellness-atlas/' + name + '-reel.mp4']),
  ...resortExamples.flatMap(name => ['thumb', 'poster', 'suite', 'practice'].map(scene => `resort-stories/${name}-${scene}.webp`)),
  ...['wellness-respiro', 'wellness-infuso', 'wellness-acqua'].map(name => 'wellness-atlas/' + name + '.webp'),
  ...['yoga-by-the-sea', 'meditation-by-the-window', 'breath-and-hands', 'raked-zen-garden',
    'botanical-ritual', 'mindful-forest-walk'].map(name => 'quiet-practice/' + name + '.webp'),
];

function bookAmazonUrl() {
  const value = process.env.BOOK_AMAZON_URL?.trim();
  if (!value) return '';
  const url = safeBookAmazonUrl(value);
  if (!url) throw new Error('BOOK_AMAZON_URL must be an HTTPS Amazon product page for the official book edition.');
  return url;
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

async function copyAsset(staging, relative, source) {
  const path = join(root, source);
  if (!(await lstat(path)).isFile()) throw new Error('Expected a regular public file at ' + source);
  const target = join(staging, relative);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(path, target);
}

// A release must contain every local editorial photo used by its HTML and srcset.
async function checkEditorialMedia(staging, entries) {
  const required = new Set();
  for (const { kind, document } of entries) {
    const fields = kind === 'offers' ? ['founderImage'] : ['image', 'founderImage'];
    const blocks = [...(document.blocks || []), ...(document.journalBlocks || [])];
    const photos = [...fields.map(field => photo(document[field])),
      ...blocks.filter(block => ['image', 'image-text'].includes(block.type)).map(block => ({src:block.image}))];
    if (kind === 'site_settings') {
      for (const { fields } of siteSettingsGroups) {
        for (const { key, type } of fields) {
          if (type === 'image' && document.shared[key]) photos.push({src:document.shared[key]});
        }
      }
    }
    for (const { src, srcset } of photos) {
      const variants = srcset ? srcset.split(', ').map(candidate => candidate.split(' ')[0]) : [];
      for (const address of [src, ...variants]) {
        if (!address) continue;
        const url = new URL(address, 'https://alchimiejourney.com');
        if (url.origin !== 'https://alchimiejourney.com' || !/^\/(media|assets)\//.test(url.pathname)) continue;
        const parts = url.pathname.slice(1).split('/').map(decodeURIComponent);
        if (parts.some(part => !part || part === '.' || part === '..' || /[\\/]/.test(part))) {
          throw new Error('Invalid editorial image path at ' + url.pathname);
        }
        required.add(parts.join('/'));
      }
    }
  }
  for (const path of required) {
    const stat = await lstat(join(staging, path)).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      throw new Error('Missing editorial photo in the Hosting build: ' + path);
    });
    if (!stat.isFile()) throw new Error('Expected an editorial photo at ' + path);
  }
}

async function buildPublic(staging, config) {
  for (const [destination, source] of Object.entries(webFiles)) {
    await copyAsset(staging, destination, join(web, source));
  }
  const brand = await readFile(join(root, 'shared/styles/brand.css'), 'utf8');
  // Cached pages can request a new stylesheet before they receive HTML with the new tokens.
  for (const [destination, source] of [
    ['site-nav.css', 'navigation/site-nav.css'],
    ['catalog/catalog.css', 'catalog/catalog.css'],
    ['legal/legal.css', 'legal/legal.css'],
  ]) {
    const sheet = await readFile(join(root, web, source), 'utf8');
    const target = join(staging, destination);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, brand + '\n' + sheet);
  }
  for (const name of webAssets) {
    // These two historical photo URLs share the same original bytes.
    const source = name === 'hero-sand.jpg' ? 'alchimie-hero.jpg' : name;
    await copyAsset(staging, 'assets/' + name, join(web, 'assets', source));
  }
  // Earlier installed service workers still request the original offer identifiers at this URL.
  await copyAsset(staging, 'alchimie-offers.js', originalOffers);
  const { entries, contentRevision, bookRevision, cmsVersions } = process.argv.includes('--sync-cms')
    ? await readPublishedContent(config)
    : await readInitialContent();
  const settings = resolveSiteSettings(entries.find(row => row.kind === 'site_settings')?.document);
  const availability = publishedSections(entries);
  const routes = {home:'/', journal:'/journal/', offers:'/offers/', book:'/book/'};
  const withdrawnRoutes = Object.keys(routes).filter(kind => !availability[kind]).map(kind => routes[kind]);
  if (process.argv.includes('--sync-media')) {
    const { revision, files } = await syncPublishedMedia(staging, config);
    const state = { release: process.env.GITHUB_SHA || null, revision, contentRevision, bookRevision, cmsVersions, withdrawnRoutes };
    await writeFile(join(staging, 'media-release.json'), JSON.stringify(state) + '\n');
    console.log('Prepared ' + files.length + ' media files from web-media.');
  } else {
    // These are the originals and responsive widths used by the initial editorial edition.
    await mkdir(join(staging, 'media'), { recursive: true });
    for (const name of seedPhotos) {
      await copyFile(join(staging, 'assets', name), join(staging, 'media', name));
    }
  }
  await checkEditorialMedia(staging, entries);
  const catalogFile = join(staging, 'catalog/index.html');
  await writeFile(catalogFile, localizeCatalogueHtml(await readFile(catalogFile,'utf8'),settings));
  const manifestFile = join(staging, 'manifest.webmanifest');
  const manifest = JSON.parse(await readFile(manifestFile,'utf8'));
  if (!availability.home) manifest.start_url = landingPage(availability);
  manifest.name = settings.shared['app.name'];
  manifest.short_name = settings.shared['app.shortName'];
  for (const [i,key] of ['brand.favicon','brand.appIcon'].entries()) {
    const path = settings.shared[key];
    if ('/' + manifest.icons[i].src !== path) {
      manifest.icons[i].src = path;
      manifest.icons[i].sizes = 'any';
    }
  }
  await writeFile(manifestFile, JSON.stringify(manifest,null,2) + '\n');
  const cover = availability.book ? photo(entries.find(entry => entry.kind === 'book').document.image) : {};
  if (process.argv.includes('--sync-media') && cover.src && !cover.srcset) {
    const url = new URL(cover.src, 'https://alchimiejourney.com');
    if (url.origin === 'https://alchimiejourney.com' && url.pathname.startsWith('/media/')) {
      // checkEditorialMedia has already validated this local path.
      const { stdout } = await promisify(execFile)(process.env.BOOK_COVER_PYTHON || 'python3', [
        join(root, 'scripts/hosting/book-cover.py'), join(staging, decodeURIComponent(url.pathname)),
        join(staging, 'book', 'covers'),
      ]);
      const { width, height, variants } = JSON.parse(stdout);
      Object.assign(cover, { width, height });
      if (variants.length) {
        const candidates = variants.map(variant => `/book/covers/${variant.name} ${variant.width}w`);
        if (variants.at(-1).width < width) candidates.push(`${cover.src} ${width}w`);
        cover.srcset = candidates.join(', ');
      }
    }
  }
  await buildCmsPages(staging, entries, config.bookAmazonUrl, cover);
  await buildJournal(staging, entries);
  const editorialSlugs = await buildEditorialPages(staging, entries);
  const defaults = await readLegalDefaults();
  const legal = entries.find(entry => entry.kind === 'legal')?.document ?? defaults.document;
  await writeFile(join(staging, 'analytics/analytics.js'), await analyticsClient(legal));
  await buildLegal(staging, legal, defaults.originals, settings);
  await buildNavigation(staging, editorialSlugs, entries, legal);
  // Refresh offline pages on publication and remove withdrawn URLs from the install list.
  const publicSections = Object.values(routes).filter(route => !withdrawnRoutes.includes(route));
  // The hero renders before the first installation takes control of the page.
  const home = entries.find(entry => entry.kind === 'home').document;
  const firstPaintImages = [];
  if (settings.shared['brand.headerLogo'] !== '/assets/alchimie-monogram-black.png') firstPaintImages.push(settings.shared['brand.headerLogo']);
  if (availability.home && hasNativeSection(home, 'home', 'hero')) {
    firstPaintImages.push(settings.shared['brand.lightLogo']);
    if (home.image) {
      const url = new URL(home.image, 'https://alchimiejourney.com');
      if (url.origin === 'https://alchimiejourney.com' && /^\/(media|assets)\//.test(url.pathname)) {
        firstPaintImages.push(url.pathname + url.search);
      }
    }
  }
  const workerPath = join(staging, 'sw.js');
  const worker = await readFile(workerPath, 'utf8');
  await writeFile(workerPath, worker.replace('__CMS_REVISION__',contentRevision)
    .replace('[/* cms-sections */]', JSON.stringify(publicSections))
    .replace('[/* first-paint-images */]', () => JSON.stringify(firstPaintImages)));

  // DC uses the existing React globals when they are already loaded. Serve them in
  // its startup script so the browser can mount with one same-origin request.
  const runtimeDir = join(root, web, 'runtime');
  const vendor = join(runtimeDir, 'react-18.3.1');
  const [license, react, reactDom, runtime] = await Promise.all([
    readFile(join(vendor, 'LICENSE'), 'utf8'),
    readFile(join(vendor, 'react.production.min.js'), 'utf8'),
    readFile(join(vendor, 'react-dom.production.min.js'), 'utf8'),
    readFile(join(runtimeDir, 'support.js'), 'utf8'),
  ]);
  const client = `/*! React and React DOM 18.3.1\n${license}*/\n${react}\n;${reactDom}\n;(() => {\n${runtime}\n})();\n`;
  await writeFile(join(staging, 'support.js'), client);
}

async function buildAdmin(staging) {
  const modules = [
    'index.html', 'styles.css', 'app.js', 'api.js', 'i18n.js', 'dom.js', 'action-icon.js', 'rich-editor.js', 'text-selection.js', 'preview-devices.js',
    'field-help.js', 'field-help-operations.js', 'mail/field-help.js', 'help.js',
    'auth/password-manager.js', 'inbox/submissions.js', 'inbox/replies.js',
    'cms/book-preview.js', 'cms/cms.js', 'cms/site-settings.js', 'cms/legal.js', 'cms/cms-fields.js', 'cms/catalogue.js', 'cms/catalogue-intro.js', 'cms/field-help.js', 'cms/pages.js',
    'cms/block-state.mjs', 'cms/block-identity.js', 'cms/content-tree.js', 'cms/request-modules.js', 'cms/request-form-preview.js', 'cms/site-release.js', 'cms/template-preview.js', 'cms/publication-status.js', 'cms/book-revision.mjs', 'cms/edition-publication.js', 'cms/draft-preview.js', 'cms/versions.js', 'cms/version-diff.mjs', 'cms/page-drafts.mjs', 'cms/page-withdrawal.js',
    'marketing/workspace.js', 'marketing/subscribers.js', 'marketing/records.js', 'marketing/field-help.js',
    'mail/composer.js', 'mail/controls.js', 'mail/media.js', 'mail/signatures.js', 'mail/courtesy.js',
    'mail/email-editor.js', 'mail/email-layout.js', 'mail/editor-i18n.js', 'mail/email-editor.css', 'media-library.js', 'media-formats.mjs', 'media-properties.js', 'cms/media.js',
  ];
  for (const file of modules) {
    await copyAsset(staging, file, join(admin, file));
  }
  await copyAsset(staging, 'assets/icon-192.png', join(web, 'assets/icon-192.png'));
  const legal = await readLegalDefaults();
  await writeFile(join(staging, 'legal-defaults.json'), JSON.stringify(legal) + '\n');
  for (const name of ['site-settings','site-settings-common','site-settings-offers','site-settings-catalog']) {
    await copyAsset(staging, name + '.mjs','supabase/functions/_shared/' + name + '.mjs');
  }
  await copyAsset(staging, 'legal-content.mjs', 'supabase/functions/_shared/legal-content.mjs');
  await buildAdminHelp(staging, join(root, 'docs/help'));
  await copyAsset(staging, 'request-modules.js', join(web, 'forms/request-modules.js'));
  await copyAsset(staging, 'cms-tree.mjs', 'supabase/functions/_shared/cms-tree.mjs');
  await copyAsset(staging, 'block-tree.mjs', 'supabase/functions/_shared/block-tree.mjs');
  await copyAsset(staging, 'page-links.mjs', 'supabase/functions/_shared/page-links.mjs');
  await copyAsset(staging, 'template-sections.mjs', 'supabase/functions/_shared/template-sections.mjs');
  await copyAsset(staging, 'journal-closing.mjs', 'supabase/functions/_shared/journal-closing.mjs');
  await copyAsset(staging, 'page-blocks.mjs', 'supabase/functions/_shared/page-blocks.mjs');
  await copyAsset(staging, 'email-html.mjs', 'supabase/functions/_shared/email-html.mjs');
  await copyAsset(staging, 'mail-images.mjs', 'supabase/functions/_shared/mail-images.mjs');
  await copyAsset(staging, 'brand.css', 'shared/styles/brand.css');
  await copyAsset(staging, 'alchimie-offers.js', originalOffers);
}

async function buildMaintenance(staging) {
  const page = join(web, 'maintenance/index.html');
  // A connected production build can use the published maintenance notice. An
  // offline maintenance deployment must still work when Supabase is unavailable.
  let document;
  if (process.argv.includes('--sync-cms') && process.env.SUPABASE_URL &&
      (process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY)) {
    try {
      const {entries} = await readPublishedContent(publicConfig());
      document = entries.find(entry => entry.kind === 'site_settings')?.document;
    } catch { console.warn('Using the bundled maintenance notice.'); }
  }
  const settings = resolveSiteSettings(document);
  const notice = (await readFile(join(root,page),'utf8'))
    .replaceAll('{{brand}}',() => html(settings.shared['brand.name']))
    .replace('{{it}}',() => html(settings.it['app.maintenance']))
    .replace('{{en}}',() => html(settings.en['app.maintenance']));
  await writeFile(join(staging,'index.html'),notice);
  await writeFile(join(staging,'404.html'),notice);
  await copyAsset(staging, 'sw.js', join(web, 'maintenance/sw.js'));
  const state = { maintenance: true, release: process.env.GITHUB_SHA || null };
  await writeFile(join(staging, 'media-release.json'), JSON.stringify(state) + '\n');
}

const { maintenance } = JSON.parse(await readFile(join(root, 'site-visibility.json'), 'utf8'));
if (typeof maintenance !== 'boolean') throw new Error('Expected a boolean maintenance setting in site-visibility.json.');
const preview = process.argv.includes('--editorial-preview');
if (preview && (process.argv.includes('--sync-cms') || process.argv.includes('--sync-media'))) {
  throw new Error('The local editorial preview uses the offline seed.');
}
await mkdir(dist, { recursive: true });
for (const [site, build] of [
  ['hosting', buildPublic],
  ['admin', buildAdmin],
]) {
  if ((site === 'hosting' && process.argv.includes('--admin')) ||
      (site === 'admin' && process.argv.includes('--public'))) continue;
  const staging = await mkdtemp(join(dist, site + '-'));
  try {
    if (site === 'hosting' && maintenance && !preview) {
      await buildMaintenance(staging);
    } else {
      const config = publicConfig();
      const amazon = bookAmazonUrl();
      if (site === 'admin') Object.assign(config,{bookAmazonUrl:amazon,siteMaintenance:maintenance && !preview});
      for (const asset of sharedAssets) {
        await copyAsset(staging, join('assets', asset), join('shared/assets', asset));
      }
      await copyAsset(staging, 'book.css', 'shared/styles/book.css');
      await copyAsset(staging, 'page-blocks.css', 'shared/styles/page-blocks.css');
      await copyAsset(staging, 'rich-text.mjs', 'supabase/functions/_shared/rich-text.mjs');
      await build(staging, {...config,bookAmazonUrl:amazon});
      await writeFile(join(staging, 'alchimie-config.js'), 'window.AlchimieConfig = ' + JSON.stringify(config) + ';\n');
    }
    const destination = join(dist, site);
    await rm(destination, { recursive: true, force: true });
    await rename(staging, destination);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  console.log('Built dist/' + site + (site === 'hosting' && maintenance && !preview ? ' for maintenance.' : '.'));
}
