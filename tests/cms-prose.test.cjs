const assert = require('node:assert/strict');
const { test } = require('node:test');
const { copyFile, mkdir, mkdtemp, readFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

test('public CMS formats narrative blocks and keeps SEO, alt text and closing links safe', async t => {
  const { buildCmsPages } = await import('../scripts/hosting/cms-pages.mjs');
  const { buildJournal } = await import('../apps/web/journal/render.mjs');
  const { readInitialContent } = await import('../scripts/hosting/cms-content.mjs');
  const { serializeRichText } = await import('../supabase/functions/_shared/rich-text.mjs');
  const dir = await mkdtemp(join(tmpdir(), 'alchimie-cms-prose-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const kind of ['home', 'offers', 'book']) {
    const target = kind === 'home' ? dir : join(dir, kind);
    await mkdir(target, { recursive: true });
    await copyFile(join(__dirname, '../apps/web', kind, 'index.html'), join(target, 'index.html'));
  }
  const { entries } = await readInitialContent();
  const document = kind => entries.find(item => item.kind === kind).document;
  const prose = serializeRichText([
    { type: 'p', runs: [{ text: 'Slow <script>', bold: true }, { text: ' rest', italic: true }] },
    { type: 'ul', runs: [{ text: 'Quiet' }] },
    { type: 'h3', runs: [{ text: 'Earth to Heart' }] },
    { type: 'blockquote', runs: [{ text: 'The book', href:'/book/' }] }
  ]);
  const markup = '<p><strong>Slow &lt;script&gt;</strong><em> rest</em></p><ul><li>Quiet</li></ul>' +
    '<h3>Earth to Heart</h3><blockquote><a href="/book/">The book</a></blockquote>';
  const title = serializeRichText([{ type:'p', runs:[{ text:'Sea & rest', bold:true }] }]);
  for (const lang of ['en', 'it']) {
    Object.assign(document('home')[lang], { heroDek: prose, founderBody: prose });
    Object.assign(document('book')[lang], { intro: prose, title });
    Object.assign(document('offer')[lang], { lede: prose, homeDesc: prose, desc: prose });
    Object.assign(document('article')[lang], { description: title, photo: title, opening: prose,
      sections: [['Heading', prose]],
      closing: serializeRichText([{ type: 'p', runs: [
        { text: 'Read [' }, { text: 'the book', italic: true }, { text: '](/book/?a=1&b=2) or [external](//elsewhere.test).' },
        { text:'[Join](/offers/)', href:'/journal/' }
      ] }])
    });
  }
  document('book').coverSize = 'medium';
  const cover = { src:'/media/book.jpg', srcset:'/media/book-480.webp 480w, /media/book-960.webp 960w', width:960, height:1440 };
  await buildCmsPages(dir, entries, 'https://www.amazon.it/dp/1234567890', cover);
  await buildJournal(dir, entries);
  for (const path of ['index.html','offers/index.html','book/index.html']) {
    const page = await readFile(join(dir, path), 'utf8');
    assert.ok(page.split('<x-dc>')[0].includes(markup), path + ' did not format the initial paint');
    assert.ok(!page.includes('@alchimie/rich:'), path + ' leaked a serialized field');
    const data = JSON.parse(page.match(/<script type="application\/json" id="cms-data">([\s\S]*?)<\/script>/)[1]);
    if (path === 'index.html') for (const lang of ['en','it']) {
      assert.equal(data.copy[lang].prose.founderBody.__html, markup);
      assert.ok(data.offers[lang].some(offer => offer.prose.desc.__html === markup));
    }
    if (path.startsWith('book')) {
      const opening = page.match(/<main\b[^>]*id="book-first-view"[\s\S]*?<\/main>/)[0];
      assert.equal(data.coverSize, 'medium');
      assert.match(opening, /data-cover-size="medium"/);
      assert.match(data.image.sizes, /26rem/);
      assert.ok(opening.indexOf('</h1>') < opening.indexOf('<img') && opening.indexOf('<img') < opening.indexOf('class="book-intro"'));
      for (const lang of ['en', 'it']) {
        const tag = opening.match(new RegExp('<img class="book-photo alc-' + lang + '"[^>]*>'))[0];
        for (const [name, value] of Object.entries(data.image)) assert.ok(tag.includes(name + '="' + value + '"'), name);
      }
      assert.match(page, /<title>Sea &amp; rest<\/title>/);
      assert.match(page, /data-book-action="buy" href="https:\/\/www\.amazon\.it\/dp\/1234567890"/);
    }
  }
  for (const lang of ['en','it']) {
    const article = await readFile(join(dir, document('article')[lang].path, 'index.html'), 'utf8');
    assert.equal(article.split(markup).length - 1, 2);
    assert.ok(article.includes('<a href="/book/?a=1&amp;b=2"><em>the book</em></a>'));
    assert.ok(article.includes('[external](//elsewhere.test)'));
    assert.ok(article.includes('<a href="/journal/">[Join](/offers/)</a>'));
    assert.ok(article.includes('alt="Sea &amp; rest"'));
    assert.ok(article.includes('name="description" content="Sea &amp; rest"'));
    assert.ok(!article.includes('@alchimie/rich:'));
  }
});
