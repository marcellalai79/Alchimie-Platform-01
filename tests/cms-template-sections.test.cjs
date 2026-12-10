const assert = require('node:assert/strict');
const { test } = require('node:test');
const { copyFile, mkdir, mkdtemp, readFile, rm } = require('node:fs/promises');
const { join } = require('node:path');
const { tmpdir } = require('node:os');

async function copyTemplates(dir) {
  for (const kind of ['home','offers','book']) {
    const target = kind === 'home' ? dir : join(dir,kind);
    await mkdir(target,{recursive:true});
    await copyFile(join(__dirname,'../apps/web',kind,'index.html'),join(target,'index.html'));
  }
}

test('native block previews use pending photos only on their own record and keep consultation fields inactive', async () => {
  const {renderNativeSection} = await import('../supabase/functions/_shared/template-sections.mjs');
  const document = {en:{title:'Story',fieldName:'Your name',modalCta:'Contact us'},it:{title:'Storia',fieldName:'Nome',modalCta:'Contattaci'}};
  const options = {preview:true,localImageUrl:field => 'blob:pending-' + field,
    offers:[{item_key:'retreat',document:{image:'/assets/offers.jpg',en:{title:'Retreat'},it:{title:'Ritiro'}}}]};
  for (const lang of ['en','it']) {
    const hero = renderNativeSection('home','hero',document,lang,options);
    const offers = renderNativeSection('home','offers',document,lang,options);
    const founder = renderNativeSection('offers','founder',document,lang,options);
    const lead = renderNativeSection('article','lead',document,lang,options);
    assert.match(hero,/src="blob:pending-image"/);
    assert.match(founder,/src="blob:pending-founderImage"/);
    assert.match(lead,/class="lead"/);
    assert.match(lead,/src="blob:pending-image"/);
    assert.match(offers,/src="\/assets\/offers.jpg"/);
    assert.doesNotMatch(offers,/blob:/);
    const preview = renderNativeSection('home','conversation',document,lang,options);
    assert.ok(preview.includes(document[lang].fieldName) && preview.includes(document[lang].modalCta));
    assert.equal((preview.match(/disabled/g) || []).length,5);
    assert.doesNotMatch(preview,/<form|type="submit"/);
    assert.doesNotMatch(renderNativeSection('home','conversation',document,lang),/<input|disabled/);
  }
});

test('Home uses the published featured label before and after hydration and removes it with its panel', async t => {
  const { buildCmsPages } = await import('../scripts/hosting/cms-pages.mjs');
  const { readInitialContent } = await import('../scripts/hosting/cms-content.mjs');
  const { templateBlocks } = await import('../supabase/functions/_shared/template-sections.mjs');
  const {entries} = await readInitialContent();
  const home = entries.find(item => item.kind === 'home').document;
  const dir = await mkdtemp(join(tmpdir(),'alchimie-home-label-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  async function render(edition = entries) {
    await copyTemplates(dir);
    await buildCmsPages(dir,edition);
    const html = await readFile(join(dir,'index.html'),'utf8');
    const {copy} = JSON.parse(html.match(/<script type="application\/json" id="cms-data">([\s\S]*?)<\/script>/)[1]);
    return {html,copy};
  }
  // Historic editions did not have this editable field.
  delete home.en.featuredLabel;
  delete home.it.featuredLabel;
  const legacy = await render();
  for (const lang of ['en','it']) assert.equal(legacy.copy[lang].featuredLabel,'Alchimie Offers');
  assert.match(legacy.html, /class="alc-cover-featured-label"><span class="alc-en">Alchimie Offers<\/span><span class="alc-it">Alchimie Offers<\/span>/);

  home.en.featuredLabel = 'Featured retreats';
  home.it.featuredLabel = 'Ritiri in evidenza';
  const published = await render();
  assert.match(published.html, /class="alc-cover-featured-label"><span class="alc-en">Featured retreats<\/span><span class="alc-it">Ritiri in evidenza<\/span>/);
  assert.match(published.html, /class="alc-cover-featured-label">{{ t\.featuredLabel }}<\/p>/);
  for (const lang of ['en','it']) assert.equal(published.copy[lang].featuredLabel,home[lang].featuredLabel);

  const empty = await render(entries.filter(item => item.kind !== 'offer'));
  home.blocks = templateBlocks(home,'home').filter(section => section.id !== 'hero');
  const withdrawn = await render();
  for (const {html,copy} of [empty,withdrawn]) {
    assert.doesNotMatch(html,/Featured retreats|Ritiri in evidenza|<p class="alc-cover-featured-label"/);
    for (const lang of ['en','it']) assert.equal(copy[lang].featuredLabel,undefined);
  }
});

test('existing pages compose native actions, nested columns and bilingual blocks in the published order', async t => {
  const { buildCmsPages } = await import('../scripts/hosting/cms-pages.mjs');
  const { buildJournal } = await import('../apps/web/journal/render.mjs');
  const { readInitialContent } = await import('../scripts/hosting/cms-content.mjs');
  const { templateBlocks, templateBlockKey } = await import('../supabase/functions/_shared/template-sections.mjs');
  const {entries} = await readInitialContent();
  const doc = kind => entries.find(item => item.kind === kind).document;
  const dir = await mkdtemp(join(tmpdir(),'alchimie-composition-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  await copyTemplates(dir);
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
    slots[0].gridSpan = 7;
    slots.unshift({type:'quote',id:'added-'+kind,gridSpan:5,en:{body:'New '+kind+' {{ t.heading }} __CMS_LITERAL__'},it:{body:'Nuovo '+kind+' <script>'}});
    slots.push({type:'text',id:'child-'+kind,gridSpan:6,parentId:slots[1].id,en:{body:'Child '+kind},it:{body:'Figlio '+kind}});
    page[templateBlockKey(kind)] = slots;
  }
  const amazon = 'https://www.amazon.com/dp/B0HTTVRBC2';
  await buildCmsPages(dir,entries,amazon);
  await buildJournal(dir,entries);
  const read = path => readFile(join(dir,path,'index.html'),'utf8');
  const book = await read('book');
  const grid = /<div class="page-grid"><div class="page-grid-row"><div class="page-grid-cell" data-grid-span="5">/;
  const nested = /<div class="page-grid"><div class="page-grid-row"><div class="page-grid-cell" data-grid-span="6">/;
  const first = book.match(/<main[^>]*id="book-first-view"[^>]*>([\s\S]*?)<\/main>/)[1];
  assert.ok(first.indexOf('added-book') < first.indexOf('<h1>'));
  assert.ok(first.indexOf(amazon) < first.indexOf('class="book-intro"'));
  assert.ok(!first.includes('book-author'));
  const live = book.match(/<x-dc>([\s\S]*?)<\/x-dc>/)[1];
  for (const edition of [first, live]) {
    assert.match(edition, grid);
    assert.match(edition, /data-grid-span="7"><h1>/);
    assert.match(edition, nested);
  }
  assert.ok(live.indexOf('section_book_0') < live.indexOf('<h1>'));
  assert.ok(live.indexOf('data-book-action="buy"') < live.indexOf('class="cms-prose book-intro"'));
  assert.ok(!live.includes('book-author'));
  assert.match(book, /Nuovo book &lt;script&gt;/);
  const home = await read('');
  assert.match(home, /class="home-first"><div class="page-grid">/);
  assert.match(home, /class="journal-first"><div class="page-grid">/);
  const hydrated = home.match(/<x-dc>([\s\S]*?)<\/x-dc>/)[1];
  assert.match(hydrated, /data-grid-span="7"><section class="alc-cover/);
  assert.match(hydrated, /data-grid-span="7"><section class="alc-journal/);
  assert.match(home, /New home \{\{ t.heading \}\} __CMS_LITERAL__/);
  const journal = home.match(/<div class="journal-first">([\s\S]*?)<\/section>/)[1];
  assert.ok(journal.indexOf('added-journal') < journal.indexOf('alc-journal'));
  assert.ok(home.indexOf('added-home',home.indexOf('class="home-first"')) < home.indexOf('alc-cover',home.indexOf('class="home-first"')));
  assert.match(home, /section id="conversation"/);
  const offers = await read('offers');
  assert.match(offers, grid);
  assert.match(offers, /data-grid-span="7"><header class="offers-intro">/);
  assert.match(offers, nested);
  assert.match(offers, /data-offer-mode="enquire" href="\/offers\/\?lang=it&amp;enquire=1#earth-to-heart"/);
  assert.match(offers, /data-block-id="added-offers"/);
  for (const lang of ['en','it']) {
    const article = await read(doc('article')[lang].path);
    assert.match(article, grid);
    assert.match(article, /data-grid-span="7"><div class="lead/);
    assert.match(article, nested);
    assert.ok(article.indexOf('added-article') < article.indexOf('<div class="lead'));
    assert.ok(article.includes(doc('article')[lang].path));
  }
  // Journal can be served without the shared Home runtime after Home is withdrawn.
  doc('home').homeWithdrawn = true;
  await copyTemplates(dir);
  await buildCmsPages(dir,entries,amazon);
  const standalone = await read('journal');
  assert.match(standalone, /data-grid-span="7"><section class="alc-journal">/);
  assert.match(standalone, nested);
  assert.match(standalone, /Figlio journal/);
});
