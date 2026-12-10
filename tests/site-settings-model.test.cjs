const test = require('node:test');
const assert = require('node:assert/strict');
const model = import('../supabase/functions/_shared/site-settings.mjs');

test('built-in site settings resolve every editor field without overwriting sparse or future translations', async () => {
  const { emptySiteSettings, siteSettingsGroups, siteSettingsIssue, resolveSiteSettings } = await model;
  const keys = siteSettingsGroups.flatMap(group => group.fields.map(field => field.key));
  assert.equal(new Set(keys).size,keys.length);
  const defaults = resolveSiteSettings();
  assert.equal(siteSettingsIssue(defaults),null);
  const doc = emptySiteSettings();
  doc.it['nav.home'] = 'Ingresso';
  doc.it['anotherEditor.futureText'] = 'Contenuto nuovo';
  assert.equal(siteSettingsIssue(doc),null);
  const resolved = resolveSiteSettings(doc);
  assert.equal(resolved.it['nav.home'],'Ingresso');
  assert.deepEqual(resolved.en,defaults.en);
  assert.deepEqual(resolved.shared,defaults.shared);
  assert.equal(Object.hasOwn(resolved.it,'anotherEditor.futureText'),false);
  assert.equal(doc.it['anotherEditor.futureText'],'Contenuto nuovo');
});

test('site settings validate localized placeholders, image paths, email and purchase destination', async () => {
  const { emptySiteSettings, siteSettingsIssue, safeBookAmazonUrl } = await model;
  const doc = emptySiteSettings();
  for (const [scope,key,value] of [
    ['it','nav.submenu','Sottomenu'], ['en','catalog.conceptImage','Image'],
    ['shared','brand.headerLogo','/media/%2e%2e/site.png'], ['shared','brand.appIcon','/media/icon.jpg'],
    ['shared','brand.lightLogo','https://outside.test/logo.png'], ['shared','contact.email','me@localhost'],
    ['shared','book.amazonUrl','https://www.amazon.it/search?ref=/dp/1234567890'],
    ['shared','book.amazonUrl','https://www.amazon.it/dp/B0HTTVRBC2/../../elsewhere'],
    ['shared','book.amazonUrl','https://www.amazon.it.evil.example/dp/B0HTTVRBC2']
  ]) {
    doc[scope][key] = value;
    assert.deepEqual(siteSettingsIssue(doc),{lang:scope,key});
    delete doc[scope][key];
  }
  doc.it['nav.submenu'] = '';
  assert.equal(siteSettingsIssue(doc,{complete:false}),null);
  doc.it['nav.submenu'] = 'Apri {name}';
  doc.shared['brand.headerLogo'] = '/media/Le%20Mie%20Foto/nuvola.png';
  doc.shared['book.amazonUrl'] = '';
  assert.equal(siteSettingsIssue(doc),null);
  const official = 'https://www.amazon.it/dp/B0HTTVRBC2';
  assert.equal(safeBookAmazonUrl(official),official);
  assert.equal(safeBookAmazonUrl('https://www.amazon.it/edizione-più-recente/dp/B0HTTVRBC2'),
    'https://www.amazon.it/edizione-pi%C3%B9-recente/dp/B0HTTVRBC2');
  assert.equal(safeBookAmazonUrl(''),'');
  assert.equal(safeBookAmazonUrl('https://example.test/dp/B0HTTVRBC2'),null);
});

test('all twelve resort film posters use shared editorial images and retain their bundled defaults', async () => {
  const { emptySiteSettings, resolveSiteSettings, siteSettingsGroups, siteSettingsIssue } = await model;
  const keys = siteSettingsGroups.find(group => group.id === 'catalogPosters').fields.map(field => field.key);
  assert.equal(keys.length,12);
  const overrides = emptySiteSettings();
  for (const key of keys) {
    assert.match(resolveSiteSettings().shared[key],/^\/assets\/resort-stories\/[a-z-]+-poster\.webp$/);
    overrides.shared[key] = '/media/updated/' + key + '.jpg';
  }
  assert.equal(siteSettingsIssue(overrides),null);
  const resolved = resolveSiteSettings(overrides);
  for (const key of keys) assert.equal(resolved.shared[key],overrides.shared[key]);
  const key = keys[0];
  overrides.shared[key] = 'https://outside.test/foreign.png';
  assert.deepEqual(siteSettingsIssue(overrides),{lang:'shared',key});
  delete overrides.shared[key];
  assert.equal(resolveSiteSettings(overrides).shared[key],resolveSiteSettings().shared[key]);
});
