const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFile, mkdir, mkdtemp, writeFile, rm } = require('node:fs/promises');
const { join } = require('node:path');
const { tmpdir } = require('node:os');

test('legal defaults retain the original headings, disclosures, links and cookie controls when a label changes', async () => {
  const { readLegalDefaults } = await import('../apps/web/legal/defaults.mjs');
  const { legalSections, legalDocumentIssue, renderLegalSection } = await import('../supabase/functions/_shared/legal-content.mjs');
  const { document, originals } = await readLegalDefaults();
  assert.equal(legalDocumentIssue(document),null);
  for (const lang of ['en','it']) {
    const source = await readFile(join(__dirname,'../apps/web/legal',lang + '.html'),'utf8');
    const locale = document[lang];
    for (const id of legalSections) {
      const expected = source.match(new RegExp('<section aria-labelledby="' + id + '">[\\s\\S]*?</section>'))[0];
      const render = () => renderLegalSection(locale,id,originals[lang][id]);
      const normalise = text => text.replace(/>\s+</g,'><').trim();
      assert.equal(normalise(render()),normalise(expected));
      const title = locale.footer.cookies;
      locale.footer.cookies = 'Test & $&';
      assert.equal(normalise(render()),normalise(expected));
      locale.footer.cookies = title;
    }
  }
  document.it.sections.privacy.body = ' ';
  assert.deepEqual(legalDocumentIssue(document),{lang:'it',group:'sections',key:'privacy',field:'body'});
});

test('one published legal edition supplies every translated footer, legal anchor and preferences button', async t => {
  const { readLegalDefaults } = await import('../apps/web/legal/defaults.mjs');
  const { buildLegal } = await import('../apps/web/legal/render.mjs');
  const { buildNavigation } = await import('../apps/web/navigation/navigation.mjs');
  const { readInitialContent, readPublishedContent } = await import('../scripts/hosting/cms-content.mjs');
  const { document, originals } = await readLegalDefaults();
  const { entries } = await readInitialContent();
  const rows = entries.map(row => ({...row,version:1}));
  t.mock.method(global,'fetch',() => Response.json(rows));
  const config = {supabaseUrl:'https://cms.example.invalid',supabaseKey:'sb_publishable_test'};
  const before = await readPublishedContent(config);
  for (const lang of ['en','it']) {
    const locale = document[lang];
    locale.title = 'Legal ' + lang;
    for (const id of ['terms','privacy','cookies']) {
      locale.sections[id] = {title:'Title '+id+' '+lang,body:'Body '+id+' '+lang+' <b>literal</b>'};
    }
    for (const key of Object.keys(locale.footer)) locale.footer[key] = lang+' '+key+' & $&';
    locale.consent.unavailable = 'Offline '+lang;
  }
  rows.push({kind:'legal',item_key:'legal',version:2,document});
  const published = await readPublishedContent(config);
  assert.notEqual(published.contentRevision,before.contentRevision);
  assert.equal(published.cmsVersions['legal/legal'],2);
  const local = await mkdtemp(join(tmpdir(),'alchimie-legal-'));
  t.after(() => rm(local,{recursive:true,force:true}));
  await writeFile(join(local,'site-nav.css'),'');
  for (const [section,path] of [['home',''],['offers','offers'],['book','book'],['catalog','catalog']]) {
    const target = join(local,path);
    await mkdir(target,{recursive:true});
    await writeFile(join(target,'index.html'),'<html lang="en"><head></head><body><!-- alchimie-site-nav:'+section+' --><!-- alchimie-form-privacy --></body></html>');
  }
  const legal = published.entries.find(row => row.kind === 'legal').document;
  await buildLegal(local,legal,originals);
  await buildNavigation(local,[],published.entries,legal);
  for (const path of ['index.html','offers/index.html','book/index.html','journal/index.html','catalog/index.html','legal/index.html','legal/it/index.html']) {
    const html = await readFile(join(local,path),'utf8');
    const footer = html.match(/<footer class="site-legal"[\s\S]*?<\/footer>/)[0];
    for (const lang of ['en','it']) {
      for (const key of Object.keys(document[lang].footer)) assert.ok(footer.includes('>'+lang+' '+key+' &amp; $&amp;<'),path);
    }
    if (!path.startsWith('legal/')) continue;
    const lang = path.includes('/it/') ? 'it' : 'en';
    assert.ok(html.includes('<h1>Legal '+lang+'</h1>'));
    assert.equal(html.split('id="operator"').length,2);
    for (const id of ['terms','privacy','cookies']) {
      assert.equal(html.split('id="'+id+'"').length,2);
      assert.ok(html.includes('<a href="#'+id+'">Title '+id+' '+lang+'</a>'));
      assert.ok(html.includes('Body '+id+' '+lang+' &lt;b&gt;literal&lt;/b&gt;'));
    }
    assert.ok(html.includes('data-analytics-unavailable>Offline '+lang+'<'));
    assert.ok(html.includes('data-analytics-preferences>'+lang+' preferences &amp; $&amp;</button>'));
  }
});
