const assert = require('node:assert/strict');
const { test } = require('node:test');
const { copyFile, mkdir, mkdtemp, readFile, rm } = require('node:fs/promises');
const { join } = require('node:path');
const { tmpdir } = require('node:os');

test('existing pages compose native actions and bilingual blocks in the published order', async t => {
  const { buildCmsPages } = await import('../scripts/hosting/cms-pages.mjs');
  const { buildJournal } = await import('../apps/web/journal/render.mjs');
  const { readInitialContent } = await import('../scripts/hosting/cms-content.mjs');
  const { templateBlocks, templateBlockKey } = await import('../supabase/functions/_shared/template-sections.mjs');
  const {entries} = await readInitialContent();
  const doc = kind => entries.find(item => item.kind === kind).document;
  const dir = await mkdtemp(join(tmpdir(),'alchimie-composition-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  for (const kind of ['home','offers','book']) {
    const target = kind === 'home' ? dir : join(dir,kind);
    await mkdir(target,{recursive:true});
    await copyFile(join(__dirname,'../apps/web',kind,'index.html'),join(target,'index.html'));
  }
  for (const kind of ['home','journal','offers','book','article']) {
    const page = doc(kind === 'journal' ? 'home' : kind);
    const slots = templateBlocks(page,kind);
    if (kind === 'article') {
      for (const key of ['opening','sections']) {
        slots.splice(slots.findIndex(slot => slot.id === key),1);
        for (const lang of ['en','it']) delete page[lang][key];
      }
    }
    if (kind === 'book') {
      // The purchase lives under the heading even though it is last in the array.
      const purchase = slots.splice(slots.findIndex(slot => slot.id === 'purchase'),1)[0];
      slots.push({...purchase, parentId:'heading'});
      slots.splice(slots.findIndex(slot => slot.id === 'author'),1);
    }
    slots.unshift({type:'quote',id:'added-'+kind,en:{body:'New '+kind+' {{ t.heading }} __CMS_LITERAL__'},it:{body:'Nuovo '+kind+' <script>'}});
    page[templateBlockKey(kind)] = slots;
  }
  const amazon = 'https://www.amazon.com/dp/B0HTTVRBC2';
  await buildCmsPages(dir,entries,amazon);
  await buildJournal(dir,entries);
  const read = path => readFile(join(dir,path,'index.html'),'utf8');
  const book = await read('book');
  const first = book.match(/<main[^>]*id="book-first-view"[^>]*>([\s\S]*?)<\/main>/)[1];
  assert.ok(first.indexOf('added-book') < first.indexOf('<h1>'));
  assert.ok(first.indexOf(amazon) < first.indexOf('class="book-intro"'));
  assert.ok(!first.includes('book-author'));
  const live = book.match(/<x-dc>([\s\S]*?)<\/x-dc>/)[1];
  assert.ok(live.indexOf('section_book_0') < live.indexOf('<h1>'));
  assert.ok(live.indexOf('data-book-action="buy"') < live.indexOf('class="cms-prose book-intro"'));
  assert.ok(!live.includes('book-author'));
  assert.match(book, /Nuovo book &lt;script&gt;/);
  const home = await read('');
  assert.match(home, /New home \{\{ t.heading \}\} __CMS_LITERAL__/);
  const journal = home.match(/<div class="journal-first">([\s\S]*?)<\/section>/)[1];
  assert.ok(journal.indexOf('added-journal') < journal.indexOf('alc-journal'));
  assert.ok(home.indexOf('added-home',home.indexOf('class="home-first"')) < home.indexOf('alc-cover',home.indexOf('class="home-first"')));
  assert.match(home, /section id="conversation"/);
  const offers = await read('offers');
  assert.match(offers, /data-offer-mode="enquire" href="\/offers\/\?lang=it&amp;enquire=1#earth-to-heart"/);
  assert.match(offers, /data-block-id="added-offers"/);
  for (const lang of ['en','it']) {
    const article = await read(doc('article')[lang].path);
    assert.ok(article.indexOf('added-article') < article.indexOf('<div class="lead'));
    assert.ok(article.includes(doc('article')[lang].path));
  }
});
