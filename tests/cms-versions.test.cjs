const assert = require('node:assert/strict');
const { test } = require('node:test');

test('A visible, B pending and an Italian-only draft C stay distinct through the next release and withdrawal', async () => {
  const { editionState, readVersionIndex, compareDocuments } = await import('../apps/admin/cms/version-diff.mjs');
  const a = { en: { title: 'Book' }, it: { title: 'Libro' } };
  const b = { ...a, en: { title: 'The book' } };
  const c = { ...b, it: { title: 'Il libro' } };
  const row = {kind:'book',item_key:'book',publication_version:2,published:b,draft:c};
  const index = version => readVersionIndex({cmsVersions:{'book/book':version}});
  assert.deepEqual(editionState(row,index(1)), {live:1,publication:'pending',draft:true});
  assert.deepEqual(editionState(row,index(2)), {live:2,publication:'live',draft:true});
  assert.deepEqual(compareDocuments(a,b,'en').fields,[{path:['en','title'],before:'Book',after:'The book'}]);
  assert.deepEqual(compareDocuments(b,c,'en').fields,[]);
  assert.deepEqual(compareDocuments(b,c,'it').fields,[{path:['it','title'],before:'Libro',after:'Il libro'}]);
  const withdrawn = {...row,kind:'page',item_key:'one',published:null,publication_version:3};
  assert.equal(editionState(withdrawn,{...index(1),'page/one':2}).publication,'pendingRemoval');
  assert.equal(editionState(withdrawn,index(1)).publication,'absent');
  assert.equal(editionState(row,readVersionIndex({})).publication,'unknown');
  assert.equal(editionState(row,readVersionIndex({cmsVersions:{'book/book':false}})).publication,'unknown');
});

test('the diff follows bilingual block identifiers, reports position, image and link changes, and ignores shifts from insertions',async () => {
  const { compareDocuments } = await import('../apps/admin/cms/version-diff.mjs');
  const block = id => ({id,type:'text',en:{body:id},it:{body:id}});
  const a = {...block('a'),type:'button',en:{href:'/old'}};
  const b = {...block('b'),type:'image',image:'/media/old.webp'};
  const c = block('c'), d = block('d'), e = block('e');
  const changedA = {...a,en:{href:'/new'}}, changedB = {...b,image:'/media/new.webp'};
  const diff = compareDocuments({blocks:[a,b,c,d]}, {blocks:[e,changedB,c,changedA]}, 'en');
  assert.deepEqual(diff.blocks.map(item => [item.id,item.added,item.removed,item.moved,item.modified]),
    [['e',true,false,false,false],['b',false,false,false,true],['a',false,false,true,true],['d',false,true,false,false]]);
  assert.deepEqual(diff.blocks[1].fields,[{path:['image'],before:'/media/old.webp',after:'/media/new.webp'}]);
  assert.deepEqual(diff.blocks[2].fields,[{path:['en','href'],before:'/old',after:'/new'}]);
  assert.deepEqual([diff.blocks[2].before,diff.blocks[2].after],[1,4]);
  assert.deepEqual(compareDocuments({blocks:[a,b]}, {blocks:[e,a,b]}, 'it').blocks.map(x=>x.id),['e']);
});

test('each release indexes the edition in its own snapshot, including republishing identical content',async t => {
  const { readInitialContent,readPublishedContent } = await import('../scripts/hosting/cms-content.mjs');
  const seed = await readInitialContent();
  const entries = seed.entries.map(item => ({...item,version:1}));
  t.mock.method(global,'fetch',async () => Response.json(entries));
  const read = () => readPublishedContent({supabaseUrl:'https://fixture.invalid',supabaseKey:'sb_publishable_test'});
  const first = await read();
  assert.equal(first.cmsVersions['book/book'],1);
  entries.find(row => row.kind === 'book').version = 3;
  const second = await read();
  assert.equal(second.cmsVersions['book/book'],3);
  assert.notEqual(first.contentRevision,second.contentRevision);
  assert.equal(first.bookRevision,second.bookRevision);
  delete entries[0].version;
  await assert.rejects(read,/Incomplete public CMS edition index/);
});
