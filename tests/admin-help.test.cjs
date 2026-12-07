const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdir, mkdtemp, readFile, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const renderer = import('../scripts/hosting/admin-help.mjs');
const marker = '<!-- admin-help-guides -->';
const shell = '<a href="#cms" data-section="cms"></a><a data-section="help" href="#help"></a>' +
  '<a href="#main">Skip</a>\n<main>' + marker + '</main>\n';

function markdown(lang, audience) {
  return [
    '# ' + lang + ' ' + audience + ' <Title>',
    '', 'An **important** introduction to `<fields>` and $&.', '',
    '## **First** topic', '',
    '1. Visit [Content](#cms) then [Versions](https://back.alchimiejourney.com/#versions).',
    '2. Use [the **help**](https://back.alchimiejourney.com/#help).', '   Follow the steps.', '',
    '- Open `[literal](#help)`.','- Enter **EN & IT**.', '',
    '```sh','## A heading inside code','<x> **literal** & [Help](#help)','```','',
    '## Next topic','',
    'Reject [an external link](https://example.test/), [a script](javascript:alert), [a sidebar lookalike](https://back.alchimiejourney.com.evil.test/#cms), [unknown](#missing) and [skip](#main).',
    '<script>alert("bad")</script> &lt;literal&gt;.', '',
  ].join('\r\n');
}

async function setup(t, index = shell) {
  const temp = await mkdtemp(join(tmpdir(), 'admin-help-'));
  t.after(() => rm(temp, {recursive:true, force:true}));
  const staging = join(temp, 'staging');
  const guides = join(temp, 'guides');
  await mkdir(staging);
  const indexFile = join(staging, 'index.html');
  await writeFile(indexFile, index);
  for (const lang of ['en','it']) {
    await mkdir(join(guides, lang), {recursive:true});
    for (const audience of ['people','agents']) {
      await writeFile(join(guides, lang, audience + '.md'), markdown(lang, audience));
    }
  }
  return { staging, guides, indexFile };
}

test('builds accessible English and Italian people and agent guides with byte-identical downloads', async t => {
  const { buildAdminHelp } = await renderer;
  const { staging, guides, indexFile } = await setup(t);
  await buildAdminHelp(staging, guides);
  const html = await readFile(indexFile, 'utf8');
  assert.ok(html.startsWith(shell.split(marker)[0]));
  assert.ok(html.endsWith(shell.split(marker)[1]));
  assert.ok(!html.includes(marker));
  const articles = [...html.matchAll(/<article lang="(en|it)" data-help-guide="(people|agents)" hidden>([\s\S]*?)<\/article>/g)];
  assert.equal(articles.length, 4);
  assert.equal(new Set(articles.map(match => match[1] + '/' + match[2])).size, 4);
  for (const [,lang,audience,article] of articles) {
    const path = lang + '/' + audience + '.md';
    assert.ok(article.includes('<header class="help-header"><h1 tabindex="-1">' + lang + ' ' + audience + ' &lt;Title&gt;</h1>'));
    assert.ok(article.includes('href="/help/' + path + '" download>' + (lang === 'it' ? 'Scarica la guida in Markdown' : 'Download guide as Markdown')));
    assert.deepEqual(await readFile(join(staging, 'help', path)), await readFile(join(guides, path)));
    assert.match(article, /<p class="help-intro">An <strong>important<\/strong> introduction to <code>&lt;fields&gt;<\/code> and \$&amp;\.<\/p>/);
    assert.equal((article.match(/<details class="help-topic" open>/g) || []).length, 1);
    assert.match(article, /<details class="help-topic" open><summary><strong>First<\/strong> topic<\/summary>/);
    assert.match(article, /<details class="help-topic"><summary>Next topic<\/summary>/);
    assert.match(article, /<div class="help-topic-body"><ol><li>Visit <a href="#cms">Content<\/a> then <a href="#versions">Versions<\/a>\.<\/li>/);
    assert.match(article, /<li>Use <a href="#help">the <strong>help<\/strong><\/a>\. Follow the steps\.<\/li><\/ol>/);
    assert.match(article, /<ul><li>Open <code>\[literal\]\(#help\)<\/code>\.<\/li>\n<li>Enter <strong>EN &amp; IT<\/strong>\.<\/li><\/ul>/);
    assert.match(article, /<pre><code>## A heading inside code\n&lt;x&gt; \*\*literal\*\* &amp; \[Help\]\(#help\)<\/code><\/pre>/);
    assert.ok(article.includes('Reject an external link, a script, a sidebar lookalike, unknown and skip.'));
    assert.ok(article.includes('&lt;script&gt;alert(&quot;bad&quot;)&lt;/script&gt; &amp;lt;literal&amp;gt;.'));
    assert.doesNotMatch(article, /<script|javascript:|example\.test|href="#missing"|href="#main"|https:\/\//i);
  }
});

test('missing or duplicated help markers fail before overwriting the admin index', async t => {
  const { buildAdminHelp } = await renderer;
  for (const index of ['<main></main>', '<main>' + marker + marker + '</main>']) {
    const { staging, guides, indexFile } = await setup(t, index);
    await assert.rejects(buildAdminHelp(staging, guides), /exactly one/);
    assert.equal(await readFile(indexFile, 'utf8'), index);
    await assert.rejects(readFile(join(staging, 'help/en/people.md')), {code:'ENOENT'});
  }
});

test('an unfinished guide cannot silently remove topics from the panel', async t => {
  const { buildAdminHelp } = await renderer;
  const { staging, guides, indexFile } = await setup(t);
  const file = join(guides, 'it/agents.md');
  await writeFile(file, '# Titolo\n\nIntroduzione senza argomenti.');
  await assert.rejects(buildAdminHelp(staging, guides), /title, an introduction and topics/);
  await writeFile(file, '# Titolo\n\nIntroduzione.\n\n## Argomento\n\n```sh\nconsole');
  await assert.rejects(buildAdminHelp(staging, guides), /Unclosed code fence/);
  assert.equal(await readFile(indexFile, 'utf8'), shell);
});
