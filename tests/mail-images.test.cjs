const assert = require('node:assert/strict');
const { test } = require('node:test');
const { canonicalMailImage, prepareMailImages } = require('../supabase/functions/_shared/mail-images.mjs');
const { emailHtml, emailText } = require('../supabase/functions/_shared/email-html.mjs');

const domain = 'https://alchimiejourney.com';
const project = 'https://gloldwwmnxfxmuarhwvf.supabase.co';
const bucket = project + '/storage/v1/object/public/web-media/';
const storedImage = bucket + 'Estate/Luce%20e%20caff%C3%A8.jpg?download=1';
const hostedImage = domain + '/media/Estate/Luce%20e%20caff%C3%A8.jpg';
const external = 'https://photos.example.test/sea.png';
const emailPrefix = '@alchimie/email:1:';
const richPrefix = '@alchimie/rich:1:';

test('editorial Storage photos and public site aliases map to the sending domain', () => {
  for (const address of [storedImage, hostedImage, hostedImage + '?v=123', hostedImage + '#photo',
    hostedImage.replace('alchimiejourney.com', 'www.alchimiejourney.com'),
    hostedImage.replace('alchimiejourney.com', 'alchimie-platform-01.web.app'),
    hostedImage.replace('alchimiejourney.com', 'alchimie-platform-01.firebaseapp.com')]) {
    assert.equal(canonicalMailImage(address), hostedImage);
  }
  assert.equal(canonicalMailImage('https://alchimie-platform-01.web.app/assets/retreat.webp'),
    domain + '/assets/retreat.webp');
  assert.equal(canonicalMailImage('https://photos.alchimiejourney.com:443/a.gif?v=2'),
    'https://photos.alchimiejourney.com/a.gif?v=2');
  assert.equal(canonicalMailImage(bucket + '100%25.png'), domain + '/media/100%25.png');
  for (const address of [external, 'https://alchimiejourney.com.evil.example/a.png',
    'https://notalchimiejourney.com/a.png', 'http://alchimiejourney.com/a.png', domain + ':4844/media/a.png',
    'https://alchimiejourney.com@evil.example/a.png', 'https://evil.example@alchimiejourney.com/a.png',
    project + '/storage/v1/object/sign/web-media/a.png', project + '/storage/v1/object/public/private/a.png',
    bucket.replace('gloldwwmnxfxmuarhwvf', 'other-project') + 'a.png', bucket + '.hidden/a.jpg',
    bucket + 'Estate/../a.jpg', bucket + 'Estate/%2e%2E/a.jpg', domain + '/media/../a.jpg',
    bucket + 'a%2fb.jpg', bucket + 'a%5cb.jpg', bucket + '%252eb.jpg', bucket + 'not-a-photo.html',
    bucket + 'bad%UTF8.jpg', null]) {
    assert.equal(canonicalMailImage(address), null, String(address));
  }
});

test('email HTML and plain alternatives contain the same branded photo inside an editable signature', () => {
  const linkedPhoto = ['a', {href:storedImage}, ['img', {src:storedImage, alt:'Sardegna'}]];
  const row = ['tr', {}, ['td', {}, linkedPhoto]];
  const signature = ['div', {'data-alchimie-signature':'10000000-0000-4000-8000-000000000001'},
    ['table', {}, ['tbody', {}, row]], ['img', {src:hostedImage, alt:'Estate'}]];
  const tree = [signature, ['p', {}, 'Link to the original ' + storedImage]];
  const saved = emailPrefix + JSON.stringify(tree);
  const result = prepareMailImages(saved);
  assert.deepEqual(result.checkUrls, [hostedImage]);
  assert.equal(result.external, false);
  assert.match(result.body, /data-alchimie-signature/);
  assert.equal((emailHtml(result.body).match(/src="https:\/\/alchimiejourney\.com\/media\//g) || []).length, 2);
  assert.ok(emailHtml(result.body).includes('href="' + storedImage + '"'));
  assert.ok(emailText(result.body).includes('Sardegna (' + hostedImage + ')'));
  assert.ok(emailText(result.body).includes('Link to the original ' + storedImage));
  assert.deepEqual(prepareMailImages(result.body), result);
});

test('legacy images are replaced in place and external links remain usable', () => {
  const source = richPrefix + JSON.stringify([['p', ['Un viaggio',3]], ['image', storedImage,'Una foto'],
    ['video',external,'Watch the interview'], ['audio',storedImage,'Ascolta']]);
  const result = prepareMailImages(source);
  assert.equal(result.external, false);
  assert.deepEqual(result.checkUrls, [hostedImage]);
  assert.equal(result.body, source.replace(storedImage, hostedImage));
  assert.ok(emailText(result.body).includes('Una foto (' + hostedImage + ')'));
  assert.ok(emailHtml(result.body).includes('href="' + external + '"'));
});

test('third-party image sources are reported but literal prose, unknown documents and historic formatting stay intact', () => {
  for (const original of [richPrefix + '[ ["image", "' + external + '", "Sea"] ]',
    emailPrefix + '[["img",{"src":"' + external + '","alt":"Sea"}]]']) {
    assert.deepEqual(prepareMailImages(original), {body:original,checkUrls:[],external:true});
  }
  for (const body of [emailPrefix + '[null]', richPrefix + '[null]', 'An example <img src="' + external + '">',
    emailPrefix + '[["a", { "href": "' + external + '" }, "Picture"]]',
    emailPrefix + JSON.stringify([['script',{},['img',{src:external}]]])]) {
    assert.deepEqual(prepareMailImages(body), {body,checkUrls:[],external:false});
  }
});

test('rewriting a photo retains the rich-text version and explicit links in a newer document', () => {
  const source = '@alchimie/rich:2:' + JSON.stringify([
    ['h2', 'Earth to Heart'], ['p', ['Read', 1, 'https://alchimiejourney.com/book/']], ['image', {align:'center'}, storedImage, 'Cover'],
  ]);
  const result = prepareMailImages(source);
  assert.equal(result.body, source.replace(storedImage, hostedImage));
  assert.deepEqual(result.checkUrls, [hostedImage]);
  assert.ok(emailHtml(result.body).includes('<p style="text-align:center"><img'));
  assert.ok(emailHtml(result.body).includes('<a href="https://alchimiejourney.com/book/"><strong>Read</strong></a>'));
  assert.ok(emailText(result.body).includes('Earth to Heart\nRead (https://alchimiejourney.com/book/)\nCover'));
});
