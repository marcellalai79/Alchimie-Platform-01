// Run with Playwright available on Node's module path and its browser installed.
// PLAYWRIGHT_BROWSER=webkit also exercises Safari's editing and focus behavior.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const playwright = require('playwright');

const origin = 'https://email-editor.invalid';
const fixtures = path.resolve(__dirname, '..');
const mime = { '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css' };
const signatureId = '167e2b61-f3f8-471c-8d37-3a4fd548444d';

function testPage(lang) {
  return `<!doctype html><html lang="${lang}"><head>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <link rel="stylesheet" href="/brand.css"><link rel="stylesheet" href="/styles.css">
    <link rel="stylesheet" href="/mail/email-editor.css"></head><body>
    <main><form class="mail-form"></form></main><script type="module">
    import { emailField } from '/mail/email-editor.js';
    import { encodeEmailTree } from '/email-html.mjs';
    import { translate } from '/i18n.js';
    const value = encodeEmailTree([
      ['p',{},'Alpha'], ['p',{},'Bravo'],
      ['table',{width:'72%',border:'1'},['caption',{},'Imported'],['tbody',{},['tr',{},['td',{colspan:'2'},'Legacy']]]],
      ['div',{'data-alchimie-signature':'${signatureId}'},['p',{},'Founder']]
    ]);
    const field = emailField({name:'body',lang:'${lang}',t:(k,v)=>translate('${lang}',k,v),label:'Body',value,maxLength:90000});
    document.querySelector('form').append(field.root);
    window.testField = field;
    </script></body></html>`;
}

async function serveLocal(page, lang) {
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    assert.equal(url.origin,origin);
    if (url.pathname === '/') return route.fulfill({ contentType:'text/html', body:testPage(lang) });
    const relative = url.pathname.slice(1);
    for (const dir of ['apps/admin','supabase/functions/_shared','shared/styles']) {
      try {
        const body = await readFile(path.join(fixtures,dir,relative));
        return route.fulfill({ body, contentType:mime[path.extname(relative)] || 'application/octet-stream' });
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
    return route.fulfill({status:404});
  });
}

test('compose in the visual email editor, change source and preview without sending mail', async t => {
  const engine = process.env.PLAYWRIGHT_BROWSER || 'chromium';
  const channel = process.env.PLAYWRIGHT_CHANNEL;
  const browser = await playwright[engine].launch(channel ? {channel} : {});
  t.after(() => browser.close());

  for (const [lang,width] of [['it',1280], ['en',320]]) await t.test(lang + ' at ' + width + 'px', async t => {
    const page = await browser.newPage({ viewport:{width,height:900}, locale:lang, serviceWorkers:'block' });
    t.after(() => page.close());
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await serveLocal(page,lang);
    await page.goto(origin);

    const editor = page.locator('.email-canvas'), layout = page.locator('.email-layout');
    const action = key => layout.locator('[data-layout-action="' + key + '"]');
    const block = layout.locator('select').nth(0), type = layout.locator('select').nth(1), widths = layout.locator('select').nth(2);
    const tab = key => page.locator('[role="tab"][id$="-tab-' + key + '"]');
    async function selectBlock(pattern) {
      const titles = await block.locator('option').allTextContents();
      const index = titles.findIndex(title => pattern.test(title));
      assert.ok(index >= 0, 'Missing block ' + pattern);
      await block.selectOption({index});
    }
    const documentValue = () => page.evaluate(() => window.testField.storage.value);
    const importTable = editor.locator('table:not([role])'), footer = editor.locator('[data-alchimie-signature]');
    const markup = node => node.evaluate(element => element.outerHTML);
    const row = editor.locator('table[role=presentation]'), cells = row.locator('td');
    async function fillCell(i, text) {
      await cells.nth(i).locator('p').first().click();
      await page.keyboard.insertText(text);
    }
    async function apply(choice) {
      await widths.selectOption(choice);
      await action('apply').click();
    }

    assert.equal(await layout.locator('summary').innerText(),lang === 'it' ? 'Blocchi e colonne' : 'Blocks and columns');
    const imported = await markup(importTable), signature = await markup(footer), initial = await documentValue();
    await selectBlock(/Bravo/);
    assert.equal(await documentValue(),initial);
    assert.ok(await block.evaluate(element => element === document.activeElement));
    await action('up').focus();
    await page.keyboard.press('Enter');
    assert.equal(await editor.locator(':scope > p').first().textContent(),'Bravo');
    assert.ok(await action('up').isDisabled());
    await type.selectOption('h2');
    await action('add').click();
    await page.keyboard.type('Heading sample');
    await type.selectOption('blockquote');
    await action('add').click();
    await page.keyboard.type('Quote sample');
    assert.equal(await editor.locator('blockquote').textContent(),'Quote sample');

    await importTable.locator('td').click();
    for (const key of ['apply','up','remove']) assert.ok(await action(key).isDisabled());
    await footer.locator('p').click();
    assert.ok(await action('remove').isDisabled());
    await widths.selectOption('6 + 6');
    await action('insertRow').click();
    assert.ok(await row.evaluate(table => table.nextElementSibling.hasAttribute('data-alchimie-signature')));
    await fillCell(0,'Left');
    await fillCell(1,'Right');
    await selectBlock(/Right$/);
    await type.selectOption('p');
    await action('add').click();
    await page.keyboard.type('Follow up');
    assert.equal(await cells.nth(1).locator('p').count(),2);
    await apply('8 + 4');
    assert.deepEqual(await cells.evaluateAll(items => items.map(cell => cell.getAttribute('width'))),['67%','33%']);
    await apply('4 + 8');
    await apply('4 + 4 + 4');
    await fillCell(2,'Third');
    await selectBlock(/Third$/);
    await apply('12');
    assert.equal(await cells.count(),1);
    assert.deepEqual(await cells.locator('p').allTextContents(),['Left','Right','Follow up','Third']);

    const undo = page.getByRole('button',{name:lang === 'it' ? 'Annulla modifica' : 'Undo',exact:true});
    const redo = page.getByRole('button',{name:lang === 'it' ? 'Ripeti modifica' : 'Redo',exact:true});
    await undo.click();
    assert.equal(await cells.count(),3);
    await redo.click();
    assert.equal(await cells.count(),1);
    await selectBlock(/Heading sample/);
    await action('remove').click();
    assert.equal(await editor.locator('h2').count(),0);
    await undo.click();
    assert.equal(await editor.locator('h2').textContent(),'Heading sample');
    const source = page.locator('.email-source'), beforeSource = await documentValue();
    await tab('source').click();
    const raw = await source.inputValue();
    assert.ok(raw.includes('width="100%"') && raw.includes('data-alchimie-signature'));
    assert.ok(!raw.includes('email-layout'));
    await tab('preview').click();
    const preview = page.locator('.email-preview-paper');
    assert.ok((await preview.innerText()).includes('Founder'));
    assert.equal(await preview.locator('[data-alchimie-signature]').count(),0);
    await tab('design').click();
    assert.equal(await documentValue(),beforeSource);
    await row.locator('p').first().click();
    await apply('6 + 6');
    assert.equal(await cells.count(),2);
    assert.equal(await markup(importTable),imported);
    assert.equal(await markup(footer),signature);

    // Reopen HTML from the two-column tool that existed before block editing.
    await tab('source').click();
    const oldCell = text => '<td width="50%" valign="top" style="padding:8px;vertical-align:top"><p>'+text+'</p></td>';
    await source.fill('<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse"><tbody><tr>'+
      oldCell('Old left') + oldCell('Old right') + '</tr></tbody></table>');
    await tab('design').click();
    await row.locator('p').first().click();
    await apply('4 + 8');
    assert.deepEqual(await cells.evaluateAll(items => items.map(cell => cell.getAttribute('width'))),['33%','67%']);
    assert.deepEqual(await cells.allTextContents(),['Old left','Old right']);

    await page.evaluate(() => window.testField.refresh('Body',true));
    assert.ok(await layout.locator('.email-layout-controls').evaluate(element => element.inert));
    assert.equal(await editor.evaluate(element => element.contentEditable),'false');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),width);
    assert.deepEqual(errors,[]);
  });
});
