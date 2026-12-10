const assert = require('node:assert/strict');
const { mkdtemp, mkdir, writeFile, readFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { dirname, join } = require('node:path');
const { test } = require('node:test');

test('menu roots, legacy parents and sibling positions resolve per edition', async () => {
  const { cmsTree } = await import('../supabase/functions/_shared/cms-tree.mjs');
  const rows = ['home','book','offers'].map(kind => ({kind,item_key:kind,draft:{},published:{}}));
  rows[0].draft.journalOrder = -1;
  rows.push({kind:'article',item_key:'old-slug',draft:{},published:{}},
    {kind:'offer',item_key:'retreat',draft:{},published:{}},
    {kind:'page',item_key:'guide',draft:{treeParent:'offers',order:-1},published:{treeParent:'menu'}});
  const draft = cmsTree(rows);
  assert.deepEqual(draft.map(node => node.id),['journal','home','offers','book']);
  assert.deepEqual(draft[0].children.map(node => node.id),['article/old-slug']);
  assert.deepEqual(draft[2].children.map(node => node.id),['page/guide','offer/retreat']);
  assert.deepEqual(cmsTree(rows,'published').map(node => node.id),['home','offers','journal','book','page/guide']);
});

test('the public menu follows published parentage and resolves article translations', async t => {
  const { buildNavigation } = await import('../apps/web/navigation/navigation.mjs');
  const { readInitialContent } = await import('../scripts/hosting/cms-content.mjs');
  const { entries } = await readInitialContent();
  const dir = await mkdtemp(join(tmpdir(), 'alchimie-menu-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  async function file(path, content) {
    const target = join(dir,path);
    await mkdir(dirname(target), {recursive:true});
    await writeFile(target,content);
  }
  await file('site-nav.css','');
  const markup = (section, links = '') => '<html lang="en"><head>' + links +
    '</head><body><!-- alchimie-site-nav:' + section + ' --></body></html>';
  for (const [path,kind] of [['','home'],['offers','offers'],['book','book'],['catalog','catalog'],['legal','legal'],['legal/it','legal']]) {
    await file(join(path,'index.html'),markup(kind));
  }
  function page(slug, treeParent, showInMenu) {
    return {kind:'page', item_key:slug, document:{slug, treeParent, showInMenu, en:{title:slug}, it:{title:slug}}};
  }
  const pages = [page('guide','menu',true),page('secret','menu',false),page('child','page/secret',true),
    page('orphan','page/withdrawn',true)];
  entries.push(...pages);
  const story = entries.find(row => row.kind === 'article');
  story.document.treeParent = 'offer/earth-to-heart';
  const retreat = entries.find(row => row.item_key === 'earth-to-heart');
  retreat.document.treeParent = 'page/guide';
  const alternates = ['en','it'].map(lang =>
    `<link rel="alternate" hreflang="${lang}" href="https://alchimiejourney.com${story.document[lang].path}">`).join('');
  for (const lang of ['en','it']) {
    await file(join(story.document[lang].path,'index.html'),markup('article',alternates));
    for (const row of pages) await file(join('p',lang,row.item_key,'index.html'),markup('page'));
  }
  const { readLegalDefaults } = await import('../apps/web/legal/defaults.mjs');
  await buildNavigation(dir, pages.map(row => row.item_key), entries, (await readLegalDefaults()).document);
  const built = await readFile(join(dir,story.document.it.path,'index.html'),'utf8');
  const primary = built.match(/<nav class="site-links"[^>]*>([\s\S]*?)<\/nav>/)[1];
  assert.match(primary,/^<[\s\S]*data-page-link="guide" href="\/p\/it\/guide\/"[^<]*>[\s\S]*?<details[^>]*>[\s\S]*?data-offer-link="earth-to-heart" href="\/offers\/\?lang=it#earth-to-heart"[\s\S]*?<details[^>]*>[\s\S]*?data-article-link=/);
  assert.ok(primary.includes('href="' + story.document.it.path + '" aria-current="page"'));
  assert.ok(primary.includes('data-menu-en="' + story.document.en.path + '"'));
  assert.equal((primary.match(/aria-current=/g) || []).length, 1);
  for (const slug of ['secret','child','orphan']) assert.ok(!primary.includes('data-page-link="' + slug + '"'));
  assert.ok(!primary.includes('data-offer-link="immersion"'));
  assert.doesNotMatch(primary,/>Pages<|>Pagine</);
  assert.match(primary,/data-site-link="catalog"[^>]*hidden/);
});
