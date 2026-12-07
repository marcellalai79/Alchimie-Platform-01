const assert = require('node:assert/strict');
const test = require('node:test');

test('default grid settings match legacy editions, and layout edits affect only the selected sibling', async () => {
  const { blockStatus } = await import('../apps/admin/cms/block-state.mjs');
  const { compareDocuments, editionState } = await import('../apps/admin/cms/version-diff.mjs');
  const first = {id:'intro', type:'text', en:{body:'Hello'}, it:{body:'Ciao'}};
  const next = {id:'second', type:'text', en:{body:'More'}, it:{body:'Altro'}};
  const published = {blocks:[first,next]};
  const draft = {blocks:[{...first,gridSpan:12,newRow:false},next]};
  const row = {kind:'page', item_key:'welcome', draft, published, publication_version:1};
  const state = block => blockStatus(block,draft,published,draft.blocks,published.blocks);
  assert.equal(editionState(row,{'page/welcome':1}).draft,false);
  assert.equal(state(draft.blocks[0]),'published');
  assert.deepEqual(compareDocuments(published,draft,'it').blocks,[]);

  Object.assign(draft.blocks[0],{gridSpan:6,newRow:true});
  assert.equal(state(draft.blocks[0]),'changedDraft');
  assert.equal(state(next),'published');
  assert.equal(editionState(row,{'page/welcome':1}).draft,true);
  for (const language of ['en','it']) {
    const [modified] = compareDocuments(published,draft,language).blocks;
    assert.equal(modified.moved,false);
    assert.deepEqual(modified.fields,[
      {path:['gridSpan'],before:12,after:6},
      {path:['newRow'],before:false,after:true}
    ]);
  }
});
