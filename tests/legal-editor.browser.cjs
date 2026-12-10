// Run against the built admin site with Playwright available on Node's module path.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { openCms } = require('./cms-browser-fixture.cjs');

test('legal edits survive section and language changes, preview is private, and publication carries both translations', async t => {
  const page = await openCms(t);
  const panel = page.locator('#legal-content');
  let saved = {revision:0, draft:null, published:null, publication_version:0};
  const writes = [];
  await page.route('**/rpc/admin_legal_content',route => route.fulfill({json:saved}));
  await page.route('**/rpc/admin_save_legal_content',route => {
    const input = route.request().postDataJSON();
    writes.push(input);
    saved = {...saved, revision:saved.revision+1, draft:input.document};
    if (input.action === 'publish') { saved.published = input.document; saved.publication_version++; }
    return route.fulfill({json:saved});
  });
  await page.locator('a[data-section=legal-content]').click();
  await panel.locator('[name=footer-privacy]').fill('Privacy del sito');
  await panel.locator('[data-legal-group=consent]').click();
  await panel.locator('[data-legal-lang=en]').click();
  await panel.locator('[name=consent-title]').fill('Your choices');
  await panel.locator('[data-legal-preview]').click();
  const preview = panel.locator('.legal-copy-preview');
  await preview.getByRole('heading',{name:'Your choices'}).waitFor();
  await preview.getByRole('button',{name:'Reject',exact:true}).click();
  assert.equal(await page.evaluate(()=>localStorage.getItem('alchimie-analytics-preference-v1')),null);
  assert.deepEqual(writes,[]);
  await panel.locator('[data-legal-preview]').click();
  await panel.locator('[data-legal-save=draft]').click();
  await panel.getByText('Bozza salvata con modifiche da pubblicare',{exact:true}).waitFor();
  assert.equal(saved.published,null);
  await page.reload();
  await panel.locator('[name=footer-privacy]').waitFor();
  assert.equal(await panel.locator('[name=footer-privacy]').inputValue(),'Privacy del sito');
  await panel.locator('[data-legal-save=publish]').click();
  await panel.getByText('Il testo salvato coincide con l’edizione pubblicata',{exact:true}).waitFor();
  assert.deepEqual(writes.map(input=>[input.action,input.expected_revision]),[['draft',0],['publish',1]]);
  assert.equal(saved.published.en.consent.title,'Your choices');
  assert.equal(saved.published.it.footer.privacy,'Privacy del sito');
});
