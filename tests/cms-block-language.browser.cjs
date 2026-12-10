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
