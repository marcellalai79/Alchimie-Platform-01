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

test('a published offer is hidden when Hosting serves a release without the Offers page', async () => {
  const { editionState } = await import('../apps/admin/cms/version-diff.mjs');
  const doc = { en:{title:'Retreat'}, it:{title:'Ritiro'} };
  const row = {kind:'offer',item_key:'earth-to-heart',published:doc,draft:doc,publication_version:3};
  const index = {'offer/earth-to-heart':3,'offers/offers':5};
  assert.deepEqual(editionState(row,index,['/offers/']),{live:null,draft:false,publication:'offersWithdrawn'});
  assert.deepEqual(editionState(row,index,[]),{live:3,draft:false,publication:'live'});
  assert.equal(editionState({...row,published:null},index,['/offers/']).publication,'absent');
  assert.equal(editionState(row,null,['/offers/']).publication,'unknown');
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

test('Home and Journal share an edition number but have independent drafts and withdrawal states', async () => {
  const {editionState,hiddenEdition,layoutDocument} = await import('../apps/admin/cms/version-diff.mjs');
  const copy = {navJournal:'Journal',journalMeta:'Storie',h1a:'Alchimie'};
  const pub = {en:copy,it:copy,journalWithdrawn:true};
  const row = {kind:'home',item_key:'home',published:pub,draft:{en:copy,it:copy},publication_version:4};
  const index = {'home/home':4,'book/book':1};
  assert.deepEqual(editionState(row,index),{live:4,draft:false,publication:'live'});
  const journal = {...row,layout:'journal'};
  assert.deepEqual(editionState(journal,index),{live:4,draft:true,publication:'absent'});
  assert.equal(editionState(journal,{'home/home':3}).publication,'pendingRemoval');
  assert.equal(editionState(journal,{'home/home':3},['/journal/']).publication,'absent');
  assert.equal(hiddenEdition({withdrawn:false,journalWithdrawn:true},'home'),false);
  assert.equal(hiddenEdition({withdrawn:false,journalWithdrawn:true},'journal'),true);
  for (const kind of ['book','offers']) {
    const fixed = {...row,kind,item_key:kind,published:{withdrawn:true,en:copy,it:copy}};
    assert.equal(editionState(fixed,{[kind+'/'+kind]:4}).publication,'absent');
    assert.equal(editionState(fixed,{[kind+'/'+kind]:3}).publication,'pendingRemoval');
  }
  const migratedDraft = {en:{...copy,journalTitle:'Il Journal'},it:copy};
  assert.deepEqual(layoutDocument(migratedDraft,'home'),layoutDocument({en:copy,it:copy},'home'));
  assert.equal(layoutDocument(migratedDraft,'journal').en.journalTitle,'Il Journal');
  assert.equal(layoutDocument({en:copy,it:copy},'journal').it.journalDescription,'Storie');
});

test('reparenting a branch moves only its root and compares positions among its siblings', async () => {
  const { compareDocuments } = await import('../apps/admin/cms/version-diff.mjs');
  const block = (id,parentId) => ({id,type:'text',en:{body:id},it:{body:id},...(parentId ? {parentId} : {})});
  const [a,b,x,y,z] = [block('a'),block('b'),block('x','a'),block('y','x'),block('z','a')];
  // Physical order across different parent groups has no editorial meaning.
  const previous = {blocks:[a,x,y,z,b]};
  assert.deepEqual(compareDocuments(previous,{blocks:[a,b,x,z,y]},'en').blocks,[]);
  const diff = compareDocuments(previous,{blocks:[a,z,b,{...x,parentId:'b'},y]},'en');
  assert.deepEqual(diff.blocks.map(item => [item.id,item.beforeParent,item.afterParent,item.before,item.after,item.moved,item.modified]),
    [['x','a','b',1,1,true,false]]);
  const sibling = compareDocuments(previous,{blocks:[a,z,x,y,b]},'en').blocks;
  assert.equal(sibling.length,1);
  assert.equal(sibling[0].beforeParent,'a'); assert.equal(sibling[0].afterParent,'a');
  assert.deepEqual([sibling[0].before,sibling[0].after].sort(),[1,2]);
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
