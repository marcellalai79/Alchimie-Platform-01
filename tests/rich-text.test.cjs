const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseRichText, plainText, richBlocks, richHtml, richInlineHtml, safeMediaUrl, safeRichHref, serializeRichText } =
  require('../supabase/functions/_shared/rich-text.mjs');

test('legacy prose and malformed formats remain literal, including markup and unknown versions', () => {
  for (const plain of ['<i>Existing copy</i>\r\n& more', '@alchimie/rich:2:[["p","Hello"]]',
    '@alchimie/rich:1:not-json', '@alchimie/rich:1:[["p",["<i>unsafe</i>",10]]]']) {
    assert.equal(parseRichText(plain), null);
    assert.equal(plainText(plain), plain);
    assert.doesNotMatch(richHtml(plain), /<i>/);
  }
  assert.equal(serializeRichText(richBlocks('Legacy\ntext')), 'Legacy\ntext');
  const looksLikeWire = '@alchimie/rich:1:[["p",["hello",1]]]';
  const escaped = serializeRichText([{ type:'p', runs:[{ text:looksLikeWire }] }]);
  assert.equal(plainText(escaped), looksLikeWire);
  assert.doesNotMatch(richHtml(escaped), /<strong>/);
});

test('editorial blocks and mixed link formatting survive editing and produce one anchor per link', () => {
  const href = '/offers/?lang=it&view=details#earth-to-heart';
  const blocks = [
    { type:'h2', runs:[{ text:'Earth' }] },
    { type:'blockquote', runs:[{ text:'Explore ' }, { text:'this', href }, { text:' retreat', bold:true, href }, { text:'.' }] },
    { type:'h3', runs:[{ text:'Listen', italic:true }] },
    { type:'ol', runs:[{ text:'Write', href:'mailto:team@example.test' }] },
  ];
  const saved = serializeRichText(blocks);
  assert.ok(saved.startsWith('@alchimie/rich:2:'));
  assert.deepEqual(parseRichText(saved), blocks);
  assert.equal(serializeRichText(richBlocks(saved)), saved);
  const link = '<a href="/offers/?lang=it&amp;view=details#earth-to-heart">this<strong> retreat</strong></a>';
  assert.equal(richHtml(saved), '<h2>Earth</h2><blockquote>Explore ' + link +
    '.</blockquote><h3><em>Listen</em></h3><ol><li><a href="mailto:team@example.test">Write</a></li></ol>');
  assert.equal(plainText(saved), 'Earth\nExplore this retreat.\nListen\n1. Write');
  assert.ok(richInlineHtml(saved).includes(link));
  assert.doesNotMatch(richInlineHtml(saved), /<(h2|h3|blockquote|ol|li)>/);
  assert.equal(plainText(serializeRichText([{ type:'p', runs:[{ text:saved }] }])), saved);
  assert.equal(serializeRichText([{ type:'p', runs:[{ text:'old', bold:true }] }]), '@alchimie/rich:1:[["p",["old",1]]]');
});

test('only validated links are written or rendered and unknown wire shapes stay literal', () => {
  for (const href of ['/book/?lang=it', '/journal/it/pratica/', 'https://photo.example.test/path', 'mailto:team@example.test']) {
    assert.equal(safeRichHref(href), href);
  }
  for (const href of ['//host.example', '/%2fother', '/%255Cother', '/path/%2e%2e//host', '/bad%URL',
    '/one\\two', '/a%0Ab', 'http://example.test/', 'mailto:a@example.test?subject=Hello',
    'javascript:void(0)', 'https://user:pass@example.test/']) {
    assert.equal(safeRichHref(href), null, href);
    assert.throws(() => serializeRichText([{type:'p',runs:[{text:'Read',href}]}]), TypeError);
    const wire = '@alchimie/rich:2:' + JSON.stringify([['p',['<Read>',0,href]]]);
    assert.equal(parseRichText(wire), null);
    assert.doesNotMatch(richHtml(wire), /<a[ >]|<Read>/);
  }
  for (const wire of ['@alchimie/rich:1:[["h2","Old literal"]]', '@alchimie/rich:1:[["p",["Test",0,"/book/"]]]',
    '@alchimie/rich:2:[["h1","Unknown"]]', '@alchimie/rich:3:[["p","Future"]]']) {
    assert.equal(plainText(wire), wire);
  }
});

test('mixed underline and alignment round-trip on individual blocks, preserving the legacy default', () => {
  const blocks = [
    { type:'p', align:'center', runs:[{ text:'One', underline:true }] },
    { type:'ul', align:'right', runs:[{ text:'Two', bold:true, italic:true, underline:true, href:'/book/' }] },
    { type:'ul', runs:[{ text:'Three' }] },
    { type:'h3', align:'center', runs:[{ text:'Four' }] },
  ];
  const saved = serializeRichText(blocks);
  assert.ok(saved.startsWith('@alchimie/rich:2:'));
  assert.deepEqual(parseRichText(saved), blocks);
  assert.equal(serializeRichText(richBlocks(saved)), saved);
  assert.equal(richHtml(saved), '<p class="rich-align-center"><u>One</u></p><ul><li class="rich-align-right"><a href="/book/"><strong><em><u>Two</u></em></strong></a></li><li>Three</li></ul><h3 class="rich-align-center">Four</h3>');
  assert.equal(plainText(saved), 'One\n• Two\n• Three\nFour');
  assert.equal(serializeRichText([{type:'p',align:'left',runs:[{text:'Original'}]}]), 'Original');
  assert.equal(serializeRichText([{type:'p',runs:[{text:'Old',bold:true,underline:false}]}]), '@alchimie/rich:1:[["p",["Old",1]]]');
  assert.equal(serializeRichText([{type:'h2',runs:[{text:'Existing'}]}]), '@alchimie/rich:2:[["h2","Existing"]]');
  assert.equal(parseRichText('@alchimie/rich:1:[["p",["text",4]]]'), null);
  for (const options of [{ align:'justify' }, { align:'center', style:'extra' }]) {
    const wire = '@alchimie/rich:2:' + JSON.stringify([['p',options,'Text']]);
    assert.equal(parseRichText(wire), null);
    assert.doesNotMatch(richHtml(wire), / style=| class=/);
  }
  assert.throws(() => serializeRichText([{type:'p',align:'justify',runs:[]}]), /alignment/);
});

test('canonical paragraphs and adjacent list items round-trip across inline, block and plain views', () => {
  const blocks = [
    { type:'p', runs:[{ text:'One ' }, { text:'<', bold:true, italic:true }, { text:'two>', bold:true, italic:true }] },
    { type:'ul', runs:[{ text:'Item' }] }, { type:'ul', runs:[{ text:'Next' }] },
    { type:'ol', runs:[{ text:'Start' }] }, { type:'ol', runs:[{ text:'Finish' }] },
  ];
  const saved = serializeRichText(blocks);
  assert.equal(serializeRichText(parseRichText(saved)), saved);
  assert.equal(richHtml(saved), '<p>One <strong><em>&lt;two&gt;</em></strong></p><ul><li>Item</li><li>Next</li></ul><ol><li>Start</li><li>Finish</li></ol>');
  assert.equal(plainText(saved), 'One <two>\n• Item\n• Next\n1. Start\n2. Finish');
  assert.doesNotMatch(richInlineHtml(saved), /<(p|ul|ol|li)>/);
  assert.equal(serializeRichText([{ type:'ul',runs:[] }]), '');
});

test('media escape labels, accept only HTTPS and can degrade to editorial text', () => {
  const blocks = [
    { type:'image', url:'https://media.example.test/p.jpg?x=1&y=2', caption:'Portrait " & <tag>' },
    { type:'audio', url:'https://media.example.test/a.mp3', caption:'Listen' },
    { type:'video', url:'https://media.example.test/v.mp4', caption:'Watch the practice' },
  ];
  const saved = serializeRichText(blocks);
  assert.deepEqual(parseRichText(saved), blocks);
  const html = richHtml(saved);
  assert.match(html, /src="https:\/\/media\.example\.test\/p\.jpg\?x=1&amp;y=2" alt="Portrait &quot; &amp; &lt;tag&gt;"/);
  assert.match(html, /<a href="https:\/\/media\.example\.test\/v\.mp4">Watch the practice<\/a>/);
  assert.doesNotMatch(html, /<tag>|<iframe|<video|<audio|autoplay/i);
  assert.match(plainText(saved), /Listen \(https:\/\/media\.example\.test\/a\.mp3\)/);
  assert.equal(richHtml(saved,{media:false}), '<p>Portrait " &amp; &lt;tag&gt;</p><p>Listen</p><p>Watch the practice</p>');
  assert.equal(plainText(saved,{media:false}), 'Portrait " & <tag>\nListen\nWatch the practice');
  for (const url of ['http://example.test/a','data:image/png,evil','javascript:alert(1)','//example.test/a',
    'https://user:pass@example.test/a','https://@example.test','https://example.test/a\nb','https://example.test/%0D%0A',
    'https://example.test\\@other.test/a']) {
    assert.equal(safeMediaUrl(url), null);
    assert.throws(() => serializeRichText([{type:'image',url,caption:'Picture'}]), TypeError);
    const stored = '@alchimie/rich:1:' + JSON.stringify([['image',url,'<script>']]);
    assert.doesNotMatch(richHtml(stored), /<script>|<img/);
  }
});
