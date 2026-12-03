const assert = require('node:assert/strict');
const { test } = require('node:test');

const publicConfig = { supabaseUrl:'https://cms.example.invalid', supabaseKey:'sb_publishable_test' };

test('the offline and public CMS snapshots have the same revision across row and object key ordering', async t => {
  const { readInitialContent, readPublishedContent } = await import('../scripts/hosting/cms-content.mjs');
  const initial = await readInitialContent();
  // JSONB key order differs from authored JSON; arrays (article paragraphs, facts) retain their order.
  const reshuffle = value => {
    if (Array.isArray(value)) return value.map(reshuffle);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).reverse().map(([key, member]) => [key, reshuffle(member)]));
  };
  const rows = reshuffle(initial.entries).reverse();
  t.mock.method(global, 'fetch', async (url, options) => {
    assert.equal(url.href, publicConfig.supabaseUrl + '/rest/v1/rpc/public_cms_content');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.apikey, publicConfig.supabaseKey);
    assert.equal(options.body, '{}');
    assert.equal(options.redirect, 'error');
    return Response.json(rows);
  });
  assert.equal((await readPublishedContent(publicConfig)).contentRevision, initial.contentRevision);
  rows.find(row => row.kind === 'article').document.it.sections.reverse();
  assert.notEqual((await readPublishedContent(publicConfig)).contentRevision, initial.contentRevision);
});

test('missing singletons, duplicate entries and failed CMS responses stop a connected build', async t => {
  const { readInitialContent, readPublishedContent } = await import('../scripts/hosting/cms-content.mjs');
  const { entries } = await readInitialContent();
  let response = () => Response.json(entries.filter(row => row.kind !== 'book'));
  t.mock.method(global, 'fetch', () => response());
  await assert.rejects(readPublishedContent(publicConfig), /Missing published CMS page: book/);
  response = () => Response.json([...entries, entries[0]]);
  await assert.rejects(readPublishedContent(publicConfig), /Duplicate CMS entry/);
  response = () => Response.json({message:'Unavailable'}, {status:503});
  await assert.rejects(readPublishedContent(publicConfig), /HTTP 503/);
  await assert.rejects(readPublishedContent({ ...publicConfig, supabaseKey:'sb_secret_test' }), /publishable or anon key/);
});
