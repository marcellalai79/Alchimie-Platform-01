const assert = require('node:assert/strict');
const { test } = require('node:test');

function memoryStorage() {
  const values = new Map();
  return { get length() { return values.size; }, key:i => [...values.keys()][i], getItem:k => values.get(k),
    setItem:(k,v) => values.set(k,v), removeItem:k => values.delete(k) };
}
const item = () => ({kind:'page', item_key:'one', revision:1, draft:{en:{title:'A'}}});

test('serializes draft saves and keeps edits typed while saving, including across a reload', async () => {
  const { recoveryStore, draftWriter } = await import('../apps/admin/cms/page-drafts.mjs');
  const storage = memoryStorage(), store = recoveryStore(storage, 'project:Marcella'), row = item();
  const writes = [], acknowledgements = [], state = [];
  let respond;
  const writer = draftWriter({row, store, report:key => state.push(key), acknowledge:(saved,clean) => acknowledgements.push(clean),
    write:(doc,rev) => {writes.push([doc.en.title,rev]); return new Promise(resolve => {respond = resolve;});}});
  row.draft.en.title = 'B'; writer.change();
  const inflight = writer.flush();
  await Promise.resolve();
  row.draft.en.title = 'C'; writer.change();
  respond({revision:2});
  await inflight;
  assert.deepEqual(writes, [['B',1]]);
  assert.deepEqual(acknowledgements, [false]);
  assert.equal(row.draft.en.title, 'C');
  assert.equal(store.entries()[0].revision, 2);
  assert.deepEqual(recoveryStore(storage, 'project:Other').entries(), []);
  writer.dispose();
  const server = item(); server.revision = 2; server.draft.en.title = 'B';
  const restored = draftWriter({row:server, store, report:key => state.push(key), acknowledge:() => {},
    write:async (doc,rev) => {writes.push([doc.en.title,rev]); return {revision:3};}});
  assert.equal(restored.restore(store.entries()[0]), true);
  await restored.flush();
  assert.deepEqual(writes, [['B',1],['C',2]]);
  assert.equal(state.at(-1), 'draftSynced');
  assert.deepEqual(store.entries(), []); restored.dispose();
});

test('offline saves retain a recoverable draft; another revision requires explicit conflict resolution', async () => {
  const { recoveryStore, draftWriter } = await import('../apps/admin/cms/page-drafts.mjs');
  const store = recoveryStore(memoryStorage(), 'project:Marcella'), row = item(), state = [];
  const writer = draftWriter({row, store, report:key => state.push(key), acknowledge:()=>{}, write:async () => {throw Error('offline');}});
  row.draft.en.title = 'B'; writer.change(); await writer.flush();
  assert.equal(state.at(-1), 'draftRetryStored'); writer.dispose();
  const server = item(); server.revision = 3;
  const recovered = draftWriter({row:server, store, report:key => state.push(key), acknowledge:()=>{}, write:async () => assert.fail('Overwrote concurrent edits')});
  recovered.restore(store.entries()[0]); assert.equal(recovered.conflict, true);
  assert.equal(state.at(-1),'draftCollision');
  assert.equal(server.draft.en.title,'B'); assert.equal(store.entries()[0].revision,1);
  await recovered.flush(); recovered.dispose();
});

test('explicit publication waits for in-flight work and no later autosave can recreate a superseded draft', async () => {
  const { recoveryStore, draftWriter } = await import('../apps/admin/cms/page-drafts.mjs');
  const row = item(), store = recoveryStore(memoryStorage(), 'owner');
  let done, n = 0;
  const writer = draftWriter({row,store,report:()=>{},acknowledge:()=>{},write:async () => {n++; return new Promise(resolve => {done=resolve;});}});
  writer.change(); const running=writer.flush(); await Promise.resolve(); writer.change();
  const publishing = writer.pause().then(() => {assert.equal(row.revision,2);writer.clear();writer.dispose();});
  done({revision:2}); await Promise.all([running,publishing]); await writer.flush();
  assert.equal(n,1); assert.deepEqual(store.entries(),[]);
});

test('withdrawal review detects bilingual block links and rich text across CMS documents', async () => {
  const { inboundPages } = await import('../supabase/functions/_shared/page-links.mjs');
  const page = {kind:'page',item_key:'old',published:{slug:'old-title'}};
  const source = {kind:'book',item_key:'book',published:{it:{intro:'@alchimie/rich:2:[["p",["Leggi",0,"/p/it/old-title/#a"]]]'}}, draft:{en:{cta:'https://elsewhere.test/p/en/old-title/'}}};
  const pending = {kind:'page',item_key:'next',draft:{blocks:[{it:{href:'https://alchimiejourney.com/p/en/old-title?ref=it'}}]}};
  const journal = {kind:'article',item_key:'journal',published:{it:{closing:'Scopri [la pratica](/p/it/old-title/).'}}};
  assert.deepEqual(inboundPages([page,source,pending,journal,{...pending,archived:true}], page), [
    {row:source,published:true,draft:false},{row:pending,published:false,draft:true},{row:journal,published:true,draft:false}]);
});
