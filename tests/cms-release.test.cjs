const {test} = require('node:test');
const assert = require('node:assert/strict');
const ticket = '11722205-f413-4658-a73f-f7e81ea44eab';
async function attempt({body={ticket}, claim=true, token='scoped', ok=true, method='POST'}={}) {
  const calls = [], writes = [];
  const {publishRequest} = await import('../supabase/functions/cms-publish/dispatch.mjs');
  const response = await publishRequest(new Request('https://edge.example/', {method,
    body:method === 'POST' ? JSON.stringify(body) : undefined}), {
    rpc:async (name, args) => { calls.push([name,args]); return claim; }, token,
    send:async (url, opts) => { writes.push([url,opts]); return {ok}; }
  });
  return {calls,writes,status:response.status};
}
test('publication dispatch requires a valid single-use ticket',async () => {
  assert.equal((await attempt({method:'GET'})).status,405);
  const invalid = await attempt({body:{ticket:'invalid'}});
  assert.equal(invalid.status,400); assert.equal(invalid.calls.length,0);
  const stale = await attempt({claim:false});
  assert.equal(stale.status,202); assert.equal(stale.writes.length,0);
  assert.deepEqual(stale.calls,[['claim_cms_release',{delivery_ticket:ticket}]]);
});
test('a ticket dispatches the fixed production workflow and records the outcome',async () => {
  const {calls,writes} = await attempt();
  assert.equal(writes.length,1);
  assert.equal(writes[0][0],'https://api.github.com/repos/marcellalai79/Alchimie-Platform-01/actions/workflows/deploy.yml/dispatches');
  assert.deepEqual(JSON.parse(writes[0][1].body),{ref:'main',inputs:{sync_media:true,cms_ticket:ticket}});
  assert.equal(calls.at(-1)[1].outcome,'queued');
  assert.equal((await attempt({ok:false})).calls.at(-1)[1].outcome,'failed');
  const backup = await attempt({token:''}); assert.equal(backup.writes.length,0);
  assert.equal(backup.calls.at(-1)[1].outcome,'scheduled');
});
