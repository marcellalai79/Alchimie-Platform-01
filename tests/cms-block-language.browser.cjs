const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openCms } = require('./cms-browser-fixture.cjs');

async function openBlock(page, item, id) {
  const record = page.locator('[data-tree-item="' + item + '"]');
  await record.locator('xpath=ancestor::div[contains(@class,"cms-tree-row")]').locator('.cms-tree-toggle').click();
  await page.locator('[data-edit-block="' + id + '"]').click();
  return page.locator('[data-block-id="' + id + '"]');
}

async function switchLanguage(page, lang, field, expected) {
  const toggle = page.locator('[data-copy-lang="' + lang + '"]');
  await toggle.click();
  await field.waitFor({state:'visible', timeout:3000});
  assert.equal(await field.getAttribute('lang'), lang);
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  assert.ok(await toggle.evaluate(node => node === document.activeElement));
  assert.match(await field.innerText(), expected);
}

test('switching IT to EN and back keeps the open Home conversation visible and editable', async t => {
  const page = await openCms(t);
  const block = await openBlock(page, 'home', 'conversation');
  const summary = block.locator('[data-field=consultSummary]');
  assert.match(await summary.innerText(), /La sessione costa/);
  await summary.fill('Conversazione modificata');
  await switchLanguage(page, 'en', summary, /The session costs/);
  await summary.fill('Edited conversation');
  await switchLanguage(page, 'it', summary, /Conversazione modificata/);
  await switchLanguage(page, 'en', summary, /Edited conversation/);
  assert.ok(await block.locator('[data-action=publishBlock]').isVisible());
});

test('Home opens the bilingual copy with its blocks, including fields missing from an older edition', async t => {
  const page = await openCms(t, entries => {
    const home = entries.find(entry => entry.kind === 'home').document;
    delete home.it.worldwide;
    for (const lang of ['en','it']) delete home[lang].featuredLabel;
  });
  const hero = await openBlock(page, 'home', 'hero');
  const blocks = {
    hero:['h1a','h1b','heroDek','ctaOffers','ctaJournal','worldwide','established','featuredLabel'],
    founder:['founderTitle','founderBody','bookLink'],
    offers:['offeringsTitleA','offeringsTitleB','offeringsDek','offerDetails','requestPlace','joinWaitlist'],
    conversation:['consultTitle','consultSummary','fieldName','fieldSeeking','consultConsent','consentErr','modalCta','consultReceived'],
    journal:['journalMeta']
  };
  for (const [id,keys] of Object.entries(blocks)) {
    const block = page.locator('#cms .page-entry[data-block-id="'+id+'"]');
    if (id !== 'hero') await block.locator('.page-block-details > summary').click();
    for (const lang of ['it','en']) {
      await page.locator('#cms [data-copy-lang="'+lang+'"]').click();
      for (const key of keys) {
        const selector = '[data-field-help="'+key+'"]';
        assert.equal(await page.locator('#cms '+selector).count(), 1, key);
        const control = block.locator(selector);
        assert.ok(await control.isVisible(), id+' '+key);
        assert.ok(await control.isEditable(), id+' '+key);
        assert.equal(await control.getAttribute('lang'),lang);
      }
      if (id === 'hero') {
        assert.equal(await hero.locator('[name=featuredLabel]').inputValue(),'Alchimie Offers');
        if (lang === 'it') assert.equal(await hero.locator('[name=worldwide]').inputValue(),'');
        await hero.getByRole('button',{name:'Foto di copertina',exact:true}).click();
        const photo = page.locator('#cms [data-upload=image] [name=image]');
        assert.ok(await photo.evaluate(node => node === document.activeElement));
        assert.ok(await photo.isEditable());
      }
    }
  }
  for (const [label,keys] of [
    ['Piè di pagina e newsletter',['footerLine','letterLabel','letterBody','letterCta','letterDone','explore','footerCopy']],
    ['Testi condivisi dei moduli',['fieldEmail','emailErr','sending','deliveryErr']],
    ['Navigazione e altre etichette',['navJournal','navCatalog','bookNav']]
  ]) {
    const group = page.getByRole('group',{name:label,exact:true});
    for (const key of keys) {
      const selector = '[data-field-help="'+key+'"]';
      assert.equal(await page.locator('#cms '+selector).count(),1,key);
      assert.ok(await group.locator(selector).isVisible(),key);
    }
  }
  assert.equal(await page.locator('#cms [data-field-help=tagline]').count(),0);
  await hero.locator('[name=featuredLabel]').fill('Seasonal picks');
  const publish = page.waitForRequest('**/rpc/admin_set_cms_block_publication');
  await hero.locator('[data-action=publishBlock]').click();
  const payload = (await publish).postDataJSON();
  assert.equal(payload.block_id,'hero');
  assert.equal(payload.document.en.featuredLabel,'Seasonal picks');
  assert.ok(!Object.hasOwn(payload.document.it,'featuredLabel'));
  assert.ok(!Object.hasOwn(payload.document.it,'worldwide'));
});

test('switching the content language keeps a custom page block open', async t => {
  const page = await openCms(t, entries => entries.push({
    kind:'page', item_key:'practice', document:{
      schemaVersion:1, slug:'practice', en:{title:'Practice'}, it:{title:'Pratica'},
      blocks:[{type:'text', id:'intro-practice', en:{body:'English text'}, it:{body:'Testo italiano'}}]
    }
  }));
  const block = await openBlock(page, 'page/practice', 'intro-practice');
  const body = block.locator('[data-field=body]');
  await switchLanguage(page, 'en', body, /English text/);
  await switchLanguage(page, 'it', body, /Testo italiano/);
  assert.ok(await block.locator('[data-action=publishBlock]').isVisible());
});

test('the block index opens a nested block by its copy and keeps edited labels, order and publication target', async t => {
  const page = await openCms(t, entries => entries.push({
    kind:'page', item_key:'retreat-plan', document:{
      schemaVersion:1, slug:'retreat-plan', en:{title:'Retreat plan'}, it:{title:'Programma del ritiro'},
      blocks:[
        {id:'day-one',type:'text',en:{body:'The first morning'},it:{body:'La prima mattina'}},
        {id:'breakfast',parentId:'day-one',type:'text',en:{body:'Breakfast together'},it:{body:'Colazione insieme'}},
        {id:'yoga',parentId:'day-one',type:'text',en:{body:'Movement practice'},it:{body:'Pratica di movimento'}}
      ]
    }
  }));
  await page.locator('[data-tree-item="page/retreat-plan"]').click();
  const index = page.getByLabel('Indice dei blocchi');
  const open = page.getByRole('button',{name:'Apri blocco'});
  const yoga = page.locator('.page-entry[data-block-id=yoga]');
  const option = index.locator('option[value=yoga]');
  assert.match(await option.innerText(),/1\.2\. Pratica di movimento.*Testo/);
  assert.ok(await open.isDisabled());
  const branch = page.locator('[data-block-id=day-one] > .page-branches');
  await branch.locator(':scope > summary').click();
  assert.ok(await yoga.isHidden());
  await index.selectOption('yoga');
  await open.focus();
  await page.keyboard.press('Enter');
  const body = yoga.locator('[data-field=body]');
  await body.waitFor({state:'visible'});
  assert.ok(await yoga.locator('summary').first().evaluate(node => node === document.activeElement));
  assert.equal(await yoga.getAttribute('data-current-block'),'');
  assert.equal(await yoga.locator('.page-block-type').textContent(),'Testo');
  assert.ok(await body.evaluate(node => Boolean(node.compareDocumentPosition(node.closest('.page-block-fields').querySelector('[name=blockParent]')) & Node.DOCUMENT_POSITION_FOLLOWING)));
  await body.fill('Movimento al tramonto');
  assert.match(await option.innerText(),/Movimento al tramonto/);
  assert.match(await yoga.locator('.page-block-name').innerText(),/Movimento al tramonto/);
  await yoga.locator('[data-action=up]').click();
  assert.equal(await index.inputValue(),'yoga');
  assert.match(await option.innerText(),/^1\.1\. Movimento al tramonto/);
  await page.locator('[data-copy-lang=en]').click();
  assert.match(await option.innerText(),/^1\.1\. Movement practice/);
  await page.locator('[data-copy-lang=it]').click();
  assert.match(await option.innerText(),/Movimento al tramonto/);
  const publish = page.waitForRequest('**/rpc/admin_set_cms_block_publication');
  await yoga.locator('[data-action=publishBlock]').click();
  const payload = (await publish).postDataJSON();
  assert.equal(payload.block_id,'yoga');
  assert.equal(payload.document.blocks.find(block => block.id === 'yoga').it.body,'Movimento al tramonto');
});

test('opening a narrow column focuses its content and returns to the invalid field on publication', async t => {
  const page = await openCms(t, entries => entries.push({
    kind:'page', item_key:'retreat-column', document:{
      schemaVersion:1, slug:'retreat-column', en:{title:'Retreat'}, it:{title:'Ritiro'},
      blocks:[{id:'quote',type:'quote',gridSpan:2,en:{body:'A new season'},it:{body:'Una nuova stagione'}}]
    }
  }));
  await page.locator('[data-tree-item="page/retreat-column"]').click();
  await page.getByLabel('Indice dei blocchi').selectOption('quote');
  await page.getByRole('button',{name:'Apri blocco'}).click();
  const dialog = page.locator('dialog.page-block-dialog[open]');
  const quote = dialog.locator('[data-field=body]');
  await quote.waitFor({state:'visible'});
  assert.ok(await quote.evaluate(node => node === document.activeElement));
  await quote.fill('');
  await dialog.locator('[data-action=publishBlock]').click();
  await dialog.locator('[data-field=body][aria-invalid=true]').waitFor({state:'visible'});
  assert.ok(await quote.evaluate(node => node === document.activeElement));
  await quote.fill('Ritrovare il proprio ritmo.');
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('.page-block-details > summary').evaluate(node => document.activeElement === node));
  assert.match(await page.getByLabel('Indice dei blocchi').locator('option[value=quote]').innerText(),/Ritrovare il proprio ritmo/);
});

test('one block preview follows unsaved copy inside a compact editor and returns to its trigger', async t => {
  const page = await openCms(t, entries => entries.push({
    kind:'page', item_key:'retreat-preview', document:{
      schemaVersion:1, slug:'retreat-preview', en:{title:'Retreat'}, it:{title:'Ritiro'},
      blocks:[
        {id:'quote',type:'quote',gridSpan:2,en:{body:'A new season'},it:{body:'Una nuova stagione'}},
        {id:'sibling',type:'text',en:{body:'Independent text'},it:{body:'Un altro blocco'}}
      ]
    }
  }));
  await page.locator('[data-tree-item="page/retreat-preview"]').click();
  const card = page.locator('.page-entry[data-block-id=quote]');
  const trigger = card.locator('[data-preview-block=quote]');
  const preview = page.locator('.edition-preview-dialog[open]');
  await trigger.click();
  assert.equal((await preview.locator('blockquote').innerText()).trim(),'Una nuova stagione');
  assert.doesNotMatch(await preview.innerText(),/Un altro blocco/);
  await page.keyboard.press('Escape');
  await preview.waitFor({state:'detached'});
  assert.ok(await trigger.evaluate(node => node === document.activeElement));
  assert.equal(await card.locator('.page-block-details').evaluate(node => node.open),false);

  await page.locator('[data-copy-lang=en]').click();
  await card.locator('.page-block-details > summary').click();
  const editor = card.locator('dialog.page-block-dialog[open]');
  const body = editor.locator('[data-field=body]');
  await body.fill('Unsaved words in English');
  await editor.locator('[data-preview-block=quote]').click();
  assert.equal((await preview.locator('blockquote').innerText()).trim(),'Unsaved words in English');
  await preview.locator('[data-copy-lang=it]').click();
  assert.equal((await preview.locator('blockquote').innerText()).trim(),'Una nuova stagione');
  await page.keyboard.press('Escape');
  await preview.waitFor({state:'detached'});
  assert.ok(await editor.isVisible());
  assert.ok(await trigger.evaluate(node => node === document.activeElement));
  assert.equal((await body.innerText()).trim(),'Unsaved words in English');
  await page.keyboard.press('Escape');
  await editor.waitFor({state:'hidden'});
  await trigger.waitFor({state:'visible', timeout:3000});
  await page.setViewportSize({width:320,height:680});
  await trigger.click();
  assert.equal((await preview.locator('blockquote').innerText()).trim(),'Unsaved words in English');
  assert.ok(await preview.evaluate(node => node.scrollWidth <= node.clientWidth));
  await preview.locator('[data-action=close]').click();
  await preview.waitFor({state:'detached'});
  assert.ok(await trigger.evaluate(node => node === document.activeElement));
  await card.locator('.page-block-details > summary').click();
  await card.locator('.page-block-fields > [data-preview-block=quote]').waitFor({state:'visible', timeout:3000});
  await card.locator('.page-block-details > summary').click();
  await card.locator(':scope > [data-preview-block=quote]').waitFor({state:'visible', timeout:3000});
});
