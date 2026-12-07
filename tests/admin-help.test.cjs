const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } = require('node:fs/promises');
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
    assert.match(article, /<details class="help-topic" open><summary><h2><strong>First<\/strong> topic<\/h2><\/summary>/);
    assert.match(article, /<details class="help-topic"><summary><h2>Next topic<\/h2><\/summary>/);
    assert.ok(!article.includes('class="help-tutorial-filter"'));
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

test('only referenced local screenshots are copied, with alternative text and unchanged downloads', async t => {
  const { buildAdminHelp } = await renderer;
  const { staging, guides, indexFile } = await setup(t);
  const folder = join(guides, 'images');
  await mkdir(folder);
  const image = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64');
  const url = 'https://back.alchimiejourney.com/help/images/';
  for (const lang of ['en','it']) {
    await writeFile(join(folder, lang + '-grid.webp'), image);
    await writeFile(join(folder, lang + '-form.webp'), image);
    const example = '![' + lang + '](' + url + lang + '-form.webp)';
    const reference = '![' + lang + ' "A" & <B>\\[1\\]](' + url + lang + '-grid.webp)';
    await writeFile(join(guides, lang, 'people.md'), markdown(lang,'people') +
      '\r\n## Tutorial – Columns\r\n\r\n1. Choose a width.\r\n2. Look at the row.\r\n3. Open it.\r\n' + reference +
      '\r\n4. Use the preview.\r\n5. Save the draft.\r\n\r\n```md\r\n' + example + '\r\n```\r\n');
  }
  await buildAdminHelp(staging, guides);
  assert.deepEqual((await readdir(join(staging, 'help/images'))).sort(), ['en-grid.webp','it-grid.webp']);
  const html = await readFile(indexFile, 'utf8');
  for (const lang of ['en','it']) {
    const file = 'help/images/' + lang + '-grid.webp';
    const enlarge = lang === 'it' ? 'Ingrandisci immagine' : 'Enlarge image';
    const expected = '<figure><a class="help-image-link" href="/' + file + '" target="_blank" rel="noopener noreferrer"><img src="/' +
      file + '" alt="' + lang + ' &quot;A&quot; &amp; &lt;B&gt;[1]" loading="lazy" decoding="async"><span>' + enlarge + '</span></a></figure>';
    assert.ok(html.includes('</ol>\n' + expected + '\n<ol start="4"><li>Use the preview.</li>\n<li>Save the draft.</li></ol>'));
    assert.ok(html.includes('aria-controls="help-topics-' + lang + '-people">' + (lang === 'it' ? 'Mostra solo i tutorial' : 'Show tutorials only')));
    assert.ok(html.includes('<details class="help-topic" data-tutorial><summary><h2>Tutorial – Columns</h2></summary>'));
    assert.deepEqual(await readFile(join(staging,file)), image);
    assert.deepEqual(await readFile(join(staging,'help',lang,'people.md')), await readFile(join(guides,lang,'people.md')));
  }
});

test('malformed, untrusted, absent and symlinked screenshots cannot enter a help release', async t => {
  const { buildAdminHelp } = await renderer;
  const { staging, guides, indexFile } = await setup(t);
  const url = 'https://back.alchimiejourney.com/help/images/';
  const file = join(guides,'it/people.md');
  const prefix = markdown('it','people') + '\n';
  for (const ref of [
    '![x](https://other.example/it-grid.webp)', '![x](' + url + '../it-grid.webp)',
    '![x](' + url + '%2E%2E%2Fit-grid.webp)', '![x](' + url + 'it-grid.html)',
    '![x](' + url + 'it-grid.webp?other)', '![x](javascript:alert)', '![](' + url + 'it-grid.webp)'
  ]) {
    await writeFile(file, prefix + ref);
    await assert.rejects(buildAdminHelp(staging,guides), /Invalid help image/);
  }
  await writeFile(file, prefix + '![Una griglia](' + url + 'it-grid.webp)');
  await mkdir(join(guides,'images'));
  await assert.rejects(buildAdminHelp(staging,guides), {code:'ENOENT'});
  await symlink(file, join(guides,'images/it-grid.webp'));
  await assert.rejects(buildAdminHelp(staging,guides), /Expected a local help image/);
  assert.equal(await readFile(indexFile,'utf8'), shell);
});
