const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseRichText, plainText, richBlocks, richHtml, richInlineHtml, safeMediaUrl, serializeRichText } =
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
