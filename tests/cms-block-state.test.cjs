const test = require('node:test');
const assert = require('node:assert/strict');

test('block state distinguishes a moved or edited block from numbering changes', async () => {
  const { blockStatus } = await import('../apps/admin/cms/block-state.mjs');
  const block = id => ({id,type:'text',en:{body:id},it:{body:id}});
  const live = ['a','b','c'].map(block);
  const [a,b,c] = structuredClone(live);
  const draft = [a,block('new'),b,c];
  const state = item => blockStatus(item,{}, {},draft,live);
  assert.equal(state(b), 'published');
  assert.equal(state(draft[1]), 'draft');
  draft.reverse();
  assert.equal(state(b), 'changedDraft');
  draft.reverse();
  b.parentId = 'c';
  assert.equal(state(b), 'changedDraft');
  b.parentId = null;
  assert.equal(state(b), 'published');
  b.it.body = 'Testo in bozza';
  assert.equal(state(b), 'changedDraft');
});

test('native section state compares its own translations, shared photo and layout visibility', async () => {
  const { blockStatus,publishedLayout } = await import('../apps/admin/cms/block-state.mjs');
  const cover = {id:'cover',type:'section'}, blocks = [cover];
  const section = {fields:['photo']};
  const pub = {en:{photo:'Cover', intro:'Hello'},it:{photo:'Copertina'},image:'/media/cover.jpg'};
  const draft = structuredClone(pub);
  const state = () => blockStatus(cover,draft,pub,blocks,blocks,section,'book');
  draft.en.intro = 'A different section';
  assert.equal(state(), 'published');
  draft.image = '/media/new.jpg';
  assert.equal(state(), 'changedDraft');
  pub.withdrawn = true;
  assert.equal(state(), 'draft');
  assert.equal(publishedLayout({homeWithdrawn:true},'journal'),true);
  assert.equal(publishedLayout({journalWithdrawn:true},'journal'),false);
});

test('Home marks only the owner of an edited label as changed', async () => {
  const { blockStatus } = await import('../apps/admin/cms/block-state.mjs');
  const { templateBlocks, templateSections } = await import('../supabase/functions/_shared/template-sections.mjs');
  const published = {en:{},it:{}};
  const blocks = templateBlocks(published, 'home');
  for (const [field, owner] of [
    ['established','hero'], ['featuredLabel','hero'], ['offerDetails','offers'],
    ['consentErr','conversation'], ['fieldEmail',null], ['letterLabel',null]
  ]) {
    const draft = {en:{},it:{[field]:'Testo modificato'}};
    for (const block of blocks) {
      const section = templateSections.home.find(item => item.id === block.id);
      assert.equal(blockStatus(block,draft,published,blocks,blocks,section,'home'),
        block.id === owner ? 'changedDraft' : 'published', field + ' / ' + block.id);
    }
  }
});
