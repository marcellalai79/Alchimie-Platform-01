const assert = require('node:assert/strict');
const {test} = require('node:test');
const {openCms} = require('./cms-browser-fixture.cjs');

async function openSubscribers(t, count) {
  const page = await openCms(t);
  const subscribers = Array.from({length:count}, (_, index) => ({
    id:String(index), email:'reader' + String(index + 1).padStart(2,'0') + '@example.invalid', lang:'it', revision:1
  }));
  await page.route('**/rpc/admin_mail_lists', route => route.fulfill({json:[]}));
  await page.route('**/rpc/admin_mail_subscribers', route => {
    const {page_offset, page_size} = route.request().postDataJSON();
    return route.fulfill({json:subscribers.slice(page_offset,page_offset + page_size)});
  });
  await page.locator('a[data-section=subscribers]').click();
  await page.locator('.subscriber-records .subscriber-entry').first().waitFor();
  return {page, subscribers};
}

test('a subscriber can keep the original address after required consent validation', async t => {
  const {page, subscribers} = await openSubscribers(t, 1);
  const [reader] = subscribers;
  const saves = [];
  await page.route('**/rpc/admin_save_subscriber', route => {
    const body = route.request().postDataJSON();
    saves.push(body);
    reader.lang = body.subscriber_lang;
    return route.fulfill({json:reader});
  });
  await page.locator('.subscriber-entry button').click();
  const form = page.locator('#subscriber-form');
  const email = form.locator('[name=subscriber_email]');
  const consent = form.locator('[name=consent_confirmed]');
  await email.fill('another@example.invalid');
  await form.locator('[type=submit]').click();
  assert.equal(await consent.evaluate(node => node.validity.valueMissing),true);
  assert.equal(saves.length,0);
  await email.fill(reader.email);
  await form.locator('[name=subscriber_lang]').selectOption('en');
  assert.equal(await consent.isVisible(),false);
  assert.equal(await form.evaluate(node => node.checkValidity()),true);
  await form.locator('[type=submit]').click();
  await page.locator('.subscriber-entry').waitFor();
  assert.equal(saves.length,1);
  assert.equal(saves[0].subscriber_email,reader.email);
  assert.equal(saves[0].subscriber_lang,'en');
  assert.equal(saves[0].consent_confirmed,false);
});

test('removing the only subscriber on the last page returns to populated results', async t => {
  const {page, subscribers} = await openSubscribers(t, 21);
  await page.route('**/rpc/admin_delete_subscriber', route => {
    const {subscriber_id} = route.request().postDataJSON();
    subscribers.splice(subscribers.findIndex(reader => reader.id === subscriber_id),1);
    return route.fulfill({status:204});
  });
  await page.locator('.subscriber-pagination button').last().click();
  await page.getByText('reader21@example.invalid',{exact:true}).waitFor();
  await page.locator('.subscriber-entry button').click();
  page.once('dialog',dialog => dialog.accept());
  await page.locator('#subscriber-form .danger').click();
  await page.getByText('reader01@example.invalid',{exact:true}).waitFor();
  assert.equal(await page.locator('.subscriber-entry').count(),20);
  assert.equal(await page.locator('.subscriber-pagination').count(),0);
});
