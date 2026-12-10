const assert = require('node:assert/strict');
const { test } = require('node:test');
const { mkdtemp, readFile, readdir, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

async function destination(t) {
  const dir = await mkdtemp(join(tmpdir(), 'alchimie-cms-journal-'));
  t.after(() => rm(dir, { recursive:true, force:true }));
  return dir;
}

function article(id) {
  const localized = lang => ({
    path:'/journal/' + lang + '/' + id + '-' + lang + '/',
    title:'Place & practice', description:'The "quiet" hour', photo:'Sea & sky',
    opening:'Look for <space> in the day.',
    sections:[['Time & place', 'Start with the walk from the house.']],
    closing:'Read [Earth & Heart](/offers/?lang=' + lang + '&view=retreat#earth-to-heart). Keep [external](//example.test/other) as text.'
  });
  return { kind:'article', item_key:id, document:{ en:localized('en'), it:localized('it'), image:'/media/portrait.webp' } };
}

test('published Journal pages pair their own translations, escape editorial text and preserve internal action links', async t => {
  const { buildJournal } = await import('../apps/web/journal/render.mjs');
  const dir = await destination(t);
  const articles = [article('practice'), article('place')];
  delete articles[1].document.image;
  await buildJournal(dir, [{kind:'offer'}, ...articles]);
  for (const entry of articles) for (const lang of ['en', 'it']) {
    const page = await readFile(join(dir, entry.document[lang].path, 'index.html'), 'utf8');
    assert.ok(page.includes('<html lang="' + lang + '">'));
    assert.ok(page.includes('<!-- alchimie-site-nav:article -->'));
    for (const locale of ['en', 'it']) {
      assert.ok(page.includes('hreflang="' + locale + '" href="https://alchimiejourney.com' + entry.document[locale].path + '"'));
    }
    assert.ok(page.includes('rel="canonical" href="https://alchimiejourney.com' + entry.document[lang].path + '"'));
    assert.ok(page.includes('<h1>Place &amp; practice</h1>'));
    assert.ok(page.includes('content="The &quot;quiet&quot; hour"'));
    assert.ok(page.includes('Look for &lt;space&gt; in the day.'));
    assert.ok(page.includes('<a href="/offers/?lang=' + lang + '&amp;view=retreat#earth-to-heart">Earth &amp; Heart</a>'));
    assert.ok(page.includes('<a href="/journal/?lang=' + lang + '">'));
    assert.ok(!page.includes('href="//example.test'));
    assert.equal(page.includes('<img src="/media/portrait.webp" alt="Sea &amp; sky">'), Boolean(entry.document.image));
  }
});

test('rejects duplicate routes, wrong locales and paths outside Journal before writing pages', async t => {
  const { buildJournal } = await import('../apps/web/journal/render.mjs');
  const dir = await destination(t);
  const record = article('place');
  await assert.rejects(buildJournal(dir, [record, structuredClone(record)]), /Duplicate CMS article path/);
  for (const path of ['/journal/en/english/', '/journal/it/../another/', '/journal/it/read/?lang=it', '/book/']) {
    const invalid = structuredClone(record);
    invalid.document.it.path = path;
    await assert.rejects(buildJournal(dir, [article('other'), invalid]), /Invalid CMS article path/);
  }
  assert.deepEqual(await readdir(dir), []);
});

test('an empty published Journal produces no article files', async t => {
  const { buildJournal } = await import('../apps/web/journal/render.mjs');
  const dir = await destination(t);
  await buildJournal(dir, []);
  assert.deepEqual(await readdir(dir), []);
});

test('articles publish the configured bilingual closing link and brand, with a working alternative after withdrawal', async t => {
  const { buildJournal } = await import('../apps/web/journal/render.mjs');
  const dir = await destination(t);
  const item = article('practice');
  const settings = {kind:'site_settings',document:{en:{'editorial.backJournal':'Read & explore'},it:{'editorial.backJournal':'Sfoglia il Journal',
    'editorial.contact':'Contatta la redazione'},shared:{'brand.name':'Terra & Cuore','contact.email':'editor@example.org','brand.favicon':'/media/brand.png'}}};
  await buildJournal(dir,[item,settings]);
  const page = lang => readFile(join(dir,item.document[lang].path,'index.html'),'utf8');
  assert.match(await page('en'), /href="\/journal\/\?lang=en">Read &amp; explore<\/a>/);
  assert.match(await page('it'), /href="\/journal\/\?lang=it">Sfoglia il Journal<\/a>/);
  assert.match(await page('it'), /<title>Place &amp; practice · Terra &amp; Cuore<\/title>/);
  assert.match(await page('it'), /rel="icon" href="\/media\/brand.png"/);
  await buildJournal(dir,[item,settings,{kind:'home',document:{homeWithdrawn:true,journalWithdrawn:true}},
    ...['offers','book'].map(kind => ({kind,document:{withdrawn:true}}))]);
  assert.match(await page('it'), /href="mailto:editor@example.org">Contatta la redazione<\/a>/);
});
