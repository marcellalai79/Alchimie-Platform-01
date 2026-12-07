const assert = require('node:assert/strict');
const { test } = require('node:test');

const tree = import('../supabase/functions/_shared/block-tree.mjs');
const ids = blocks => blocks.map(block => block.id);

test('block order follows parents and preserves the stored order of their siblings', async () => {
  const { blockTree, orderedBlocks, subtreeIds } = await tree;
  const blocks = [{id:'inner',parentId:'a'}, {id:'root'}, {id:'b',parentId:'root'},
    {id:'other',parentId:null}, {id:'a',parentId:'root'}];
  assert.deepEqual(ids(orderedBlocks(blocks)), ['root','b','a','inner','other']);
  const roots = blockTree(blocks);
  assert.equal(roots[0].children[1].children[0].depth, 2);
  assert.deepEqual([...subtreeIds(blocks, 'a')], ['a','inner']);
  assert.deepEqual(ids(orderedBlocks([{id:'b'}, {id:'a'}])), ['b','a']);
});

test('self-links, cycles without a root, missing parents and invalid or duplicate IDs fail', async () => {
  const { blockTree } = await tree;
  for (const invalid of [
    [{id:'root'}, {id:'a',parentId:'b'}, {id:'b',parentId:'a'}],
    [{id:'a',parentId:'a'}], [{id:'a',parentId:42}], [{id:'a',parentId:'missing'}],
    [{id:'a'}, {id:'a'}], [{id:'invalid/id'}], [{id:'x'.repeat(97)}]
  ]) assert.throws(() => blockTree(invalid), TypeError);
});

test('only legacy templates with no composition inherit native sections', async () => {
  const { orderedTemplateBlocks } = await import('../supabase/functions/_shared/template-sections.mjs');
  assert.ok(ids(orderedTemplateBlocks({}, 'book')).includes('author'));
  assert.deepEqual(orderedTemplateBlocks({blocks:[]}, 'book'), []);
  assert.deepEqual(ids(orderedTemplateBlocks({blocks:[{id:'heading',type:'section'}]}, 'book')), ['heading']);
  assert.throws(() => orderedTemplateBlocks({blocks:null}, 'book'), TypeError);
});

test('moving an intact subtree before another sibling, into a child group, and back to the root', async () => {
  const { moveBlock } = await tree;
  const blocks = [{id:'a'}, {id:'child',parentId:'a',it:{body:'Testo'}}, {id:'b'}, {id:'c'}];
  const grouped = moveBlock(blocks, 'a', 'c');
  assert.deepEqual(ids(grouped), ['b', 'c', 'a', 'child']);
  assert.equal(grouped[2].parentId, 'c');
  assert.equal(grouped[3], blocks[1]);
  assert.deepEqual(ids(moveBlock(grouped, 'a', null, 'b')), ['a','child','b','c']);
  assert.throws(() => moveBlock(blocks, 'a', 'child'), TypeError);
  assert.throws(() => moveBlock(blocks, 'a', 'missing'), TypeError);
  assert.throws(() => moveBlock(blocks, 'a', 'b', 'c'), TypeError);
  assert.throws(() => moveBlock(blocks, 'missing'), TypeError);
  assert.deepEqual(blocks[0], {id:'a'});
});

test('public page output and draft preview render the same hierarchy and keep the translated action', async () => {
  const { renderPageContent } = await import('../supabase/functions/_shared/page-blocks.mjs');
  const blocks = [
    {id:'other',type:'text',en:{body:'Last'},it:{body:'Ultimo'},parentId:'root'},
    {id:'link',type:'button',parentId:'intro',en:{href:'/book/?lang=en',label:'The book'},it:{href:'/book/?lang=it',label:'Il libro'}},
    {id:'intro',type:'text',en:{body:'First'},it:{body:'Primo'}},
    {id:'root',type:'quote',en:{body:'Quote'},it:{body:'Citazione'}}
  ];
  for (const lang of ['en','it']) {
    const markup = renderPageContent({blocks}, lang);
    assert.deepEqual([...markup.matchAll(/data-block-id="([^"]+)"/g)].map(match=>match[1]), ['intro','link','root','other']);
    assert.ok(markup.includes('href="/book/?lang=' + lang + '"'));
    assert.ok(!markup.includes('href="/offers/'));
  }
});
