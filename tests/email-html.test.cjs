const assert = require('node:assert/strict');
const { test } = require('node:test');
const { randomUUID } = require('node:crypto');
const { cleanEmailTree, encodeEmailTree, emailHtml, emailText, isEmailDocument, safeEmailHref } = require('../supabase/functions/_shared/email-html.mjs');
const { plainText, richHtml } = require('../supabase/functions/_shared/rich-text.mjs');
const { MailIssue, draftPayload } = require('../supabase/functions/outbound-mail/resend.mjs');
const { sendNext } = require('../supabase/functions/outbound-mail/delivery.mjs');

const link = 'https://alchimie.example.test/offers/?lang=it&view=retreat';
const photo = 'https://static.example.test/beach.jpg';
const template = [
  ['h2', {style:'color: #61454b; text-align:center'}, 'Una lettera dal mare'],
  ['table', {role:'presentation', width:'100%', cellpadding:'0'}, ['tbody', {}, ['tr', {},
    ['td', {style:'padding: 12px 8px; width:50%'}, ['img', {src:photo, alt:'Il mare al tramonto'}]],
    ['td', {width:'50%'}, ['p', {}, 'Un viaggio ', ['strong', {}, 'per te'], '.'],
      ['a', {href:link, style:'display:inline-block; background-color:#48342d; color:white; padding:8px 16px'}, 'Scopri il ritiro']]
  ]]],
  ['hr', {}], ['ol', {start:'2'}, ['li', {}, 'Respira'], ['li', {}, 'Ascolta']],
];

test('email markup round-trips the editable newsletter layout and includes descriptive plain links', () => {
  const saved = encodeEmailTree(template);
  assert.ok(isEmailDocument(saved));
  assert.equal(encodeEmailTree(cleanEmailTree(template)), saved);
  const html = emailHtml(saved);
  assert.match(html, /<h2 style="color:#61454b;text-align:center">/);
  assert.match(html, /<table role="presentation" width="100%" cellpadding="0"><tbody><tr>/);
  assert.match(html, /<img src="https:\/\/static\.example\.test\/beach\.jpg" alt="Il mare al tramonto">/);
  assert.match(html, /href="[^"]+lang=it&amp;view=retreat" style="display:inline-block;background-color:#48342d;color:white;padding:8px 16px"/);
  assert.match(html, /<ol start="2"><li>Respira<\/li><li>Ascolta<\/li>/);
  const plain = emailText(saved);
  assert.ok(plain.includes('Il mare al tramonto (' + photo + ')'));
  assert.ok(plain.includes('Scopri il ritiro (' + link + ')'));
  assert.match(plain, /Un viaggio per te\./);
  assert.match(plain, /2\. Respira\n3\. Ascolta/);
  assert.match(plain, /^Una lettera dal mare\n/);
  assert.match(plain, /\)\tUn viaggio per te\./);
});

test('the sender rebuilds only allowed elements, declarations and attributes even for a hand-written stored tree', () => {
  const raw = [['div', {id:'private', 'data-custom':'removed', style:'color:blue; custom-property:mixed; background-image:none'},
    ['custom-area', {}, ['em', {title:'"description" & more'}, '<literal>']],
    ['style', {}, '.presentation {}'], ['a', {href:'http://example.test/unavailable'}, 'Site'],
    ['img', {src:'relative-photo', alt:'Unavailable photo'}]]];
  let removed = 0;
  const normalized = encodeEmailTree(raw, {onOmit() { removed++; }});
  assert.ok(removed >= 5);
  const rendered = '<div style="color:blue"><em title="&quot;description&quot; &amp; more">&lt;literal&gt;</em>SiteUnavailable photo</div>';
  assert.equal(emailHtml(normalized), rendered);
  assert.equal(emailHtml('@alchimie/email:1:' + JSON.stringify(raw)), rendered);
  assert.equal(encodeEmailTree([]), '');
  assert.equal(encodeEmailTree([['style', {}, 'unused']]), '');
  assert.equal(emailText(encodeEmailTree([['p', {}, ['br', {}]]])), '');
  assert.equal(safeEmailHref(' mailto:hello@example.test '), 'mailto:hello@example.test');
  assert.equal(safeEmailHref('mailto:hello@example.test?cc=extra@example.test'), null);
  assert.equal(safeEmailHref('https://user:pass@example.test'), null);
  let tooDeep = 'content';
  for (let n = 0; n < 70; n++) tooDeep = ['span', {}, tooDeep];
  assert.throws(() => encodeEmailTree([tooDeep]), RangeError);
});

test('old drafts and literal markup keep matching their original text and HTML when rendered', () => {
  for (const old of ['I wrote <p>literally</p>\nLine two', '@alchimie/email:2:[["p",{},"Later format"]]',
    '@alchimie/email:1:[null]', '@alchimie/rich:1:[["p",["Ciao",1]],["image","https://images.example.test/p.jpg","Una foto"]]']) {
    assert.equal(isEmailDocument(old), false);
    assert.equal(emailText(old), plainText(old));
    assert.equal(emailHtml(old), richHtml(old));
  }
});

test('editorial alignment reaches email clients as an inline style and underline stays readable as text', () => {
  const body = '@alchimie/rich:2:[["p",{"align":"center"},["Read",4]],["ol",{"align":"right"},"Today"]]';
  assert.equal(emailHtml(body), '<p style="text-align:center"><u>Read</u></p><ol><li style="text-align:right">Today</li></ol>');
  assert.equal(emailText(body), 'Read\n1. Today');
});

test('email resolves editorial page links on the public domain while web links and metadata keep their original form', () => {
  const path = '/offers/?lang=it&view=retreat#earth-to-heart';
  const address = 'https://alchimiejourney.com' + path;
  const external = 'https://publisher.example.test/book';
  const body = '@alchimie/rich:2:' + JSON.stringify([
    ['p', ['Earth ', 1, path], ['to Heart', 2, path], ' · ', ['Publisher', 0, external], ' · ', [external, 0, external]],
    ['ol', ['Contact', 0, 'mailto:team@example.test']],
  ]);
  assert.ok(richHtml(body).includes('href="/offers/?lang=it&amp;view=retreat#earth-to-heart"'));
  assert.equal(plainText(body), 'Earth to Heart · Publisher · ' + external + '\n1. Contact');
  const html = emailHtml(body);
  assert.ok(html.includes('<a href="' + address.replace('&','&amp;') + '"><strong>Earth </strong><em>to Heart</em></a>'));
  assert.ok(html.includes('<a href="' + external + '">Publisher</a>'));
  assert.equal(emailText(body), 'Earth to Heart (' + address + ') · Publisher (' + external + ') · ' + external + '\n1. Contact (mailto:team@example.test)');
});

test('the same HTML and text reach transactional mail and campaigns with the campaign unsubscribe footer', async () => {
  const signatureId = randomUUID();
  const body = encodeEmailTree([...template, ['div', {'data-alchimie-signature':signatureId}, ['p', {}, 'Il team Alchimie']]]), id = randomUUID(), acceptedId = randomUUID();
  assert.ok(emailHtml(body, {editing:true}).includes(signatureId));
  const job = {id, body, first_attempt_at:new Date().toISOString(), kind:'reply', email:'visitor@example.test', subject:'Una lettera'};
  const requests = [];
  const store = {claim:() => job, finish() {}};
  const clients = {reply: {request: async (...args) => {
    requests.push(args);
    if (requests.length === 1) throw new MailIssue('queued', 'provider_unavailable');
    return {id:acceptedId};
  }}};
  assert.equal((await sendNext(store, clients)).outcome, 'queued');
  assert.equal((await sendNext(store, clients)).outcome, 'accepted');
  const [request, retry] = requests;
  assert.equal(JSON.stringify(request), JSON.stringify(retry));
  assert.deepEqual(request[3], {'Idempotency-Key':'alchimie-reply/' + id});
  assert.equal(request[2].html, emailHtml(body));
  assert.equal(request[2].text, emailText(body));
  const campaign = draftPayload(job, 'test-segment');
  assert.equal(campaign.html, request[2].html + '<p><a href="{{{RESEND_UNSUBSCRIBE_URL}}}">Unsubscribe / Annulla iscrizione</a></p>');
  assert.equal(campaign.text, request[2].text + '\n\nUnsubscribe / Annulla iscrizione: {{{RESEND_UNSUBSCRIBE_URL}}}');
  for (const part of [request[2].html, request[2].text, campaign.html, campaign.text]) {
    assert.equal(part.split('Il team Alchimie').length - 1, 1);
    assert.ok(!part.includes(signatureId));
  }
});

test('a reply waits for its own published photo, starts its delivery clock and retries the same hosted payload', async () => {
  const uploaded = 'https://gloldwwmnxfxmuarhwvf.supabase.co/storage/v1/object/public/web-media/cover.jpg';
  const published = 'https://alchimiejourney.com/media/cover.jpg';
  const body = encodeEmailTree([...template, ['img', {src:uploaded,alt:'Arrival'}]]);
  const job = {id:randomUUID(), hosted_images:true, first_attempt_at:new Date(Date.now()-25*3600000).toISOString(),
    kind:'reply', body, email:'visitor@example.test', subject:'Your enquiry'};
  const store = {
    claim:() => ({...job}),
    finish() {},
    beginReply() { assert.ok(!job.send_started_at); return job.send_started_at = new Date().toISOString(); }
  };
  const fetched = [], provider = [];
  let publishedType = 'text/html';
  function hosting(url, options) {
    fetched.push(url);
    assert.equal(options.method, 'HEAD');
    assert.equal(options.redirect, 'error');
    return new Response(null, {headers:{'Content-Type':publishedType}});
  }
  const clients = {reply:{ request:async (...args) => {
    provider.push(args);
    if (provider.length === 1) throw new MailIssue('queued','provider_unavailable');
    return {id:randomUUID()};
  }}};
  assert.deepEqual(await sendNext(store,clients,hosting), {outcome:'queued',code:'media_pending'});
  assert.equal(job.send_started_at,undefined);
  assert.equal(provider.length,0);
  publishedType = 'image/jpeg';
  assert.deepEqual(await sendNext(store,clients,hosting), {outcome:'queued',code:'provider_unavailable'});
  publishedType = 'text/html';
  assert.deepEqual(await sendNext(store,clients,hosting), {outcome:'accepted'});
  assert.deepEqual(fetched,[published,published]);
  assert.deepEqual(provider[0],provider[1]);
  assert.equal(provider[0][3]['Idempotency-Key'],'alchimie-reply/'+job.id);
  for (const part of [provider[0][2].html,provider[0][2].text]) {
    assert.ok(part.includes(published) && part.includes(photo));
    assert.ok(!part.includes(uploaded));
  }
  assert.equal(job.body,body);
});
