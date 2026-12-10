// Run against the build artifact, where Firebase resolves each browser import.
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { resolve, dirname } = require('node:path');
const { test } = require('node:test');

const admin = resolve(__dirname, '../dist/admin');

test('request forms, legal texts and the media library each have a sidebar link under Editorial CMS', async () => {
  const html = await readFile(resolve(admin, 'index.html'), 'utf8');
  const groups = [...html.matchAll(/<div class="nav-group">([\s\S]*?)<\/div>/g)];
  for (const route of ['request-modules','legal-content','media']) {
    const owners = groups.filter(([, group]) => group.includes('data-section="' + route + '"'));
    assert.equal(owners.length, 1);
    assert.match(owners[0][1], /<h2 data-text="editorialCms"/);
    assert.ok(owners[0][1].includes('href="#' + route + '" data-section="' + route + '"'));
  }
});

test('Help ships a guide and its original Markdown for each audience and panel language', async () => {
  const html = await readFile(resolve(admin, 'index.html'), 'utf8');
  for (const [guide, route] of [['people', 'help'], ['agents', 'help-agents']]) {
    assert.ok(html.includes('href="#' + route + '" data-section="' + route + '"'));
    for (const lang of ['en', 'it']) {
      const path = `help/${lang}/${guide}.md`;
      const source = await readFile(resolve(__dirname, '../docs', path), 'utf8');
      const download = await readFile(resolve(admin, path), 'utf8');
      assert.equal(download, source);
      const article = [...html.matchAll(/<article\b([^>]*)>([\s\S]*?)<\/article>/g)]
        .find(([, attrs]) => attrs.includes(`data-help-guide="${guide}"`) && attrs.includes(`lang="${lang}"`));
      assert.ok(article, path);
      assert.ok(article[2].includes(path));
      assert.equal([...article[2].matchAll(/<summary\b/g)].length, [...source.matchAll(/^## /gm)].length);
      for (const [, target] of source.matchAll(/\]\(https:\/\/back\.alchimiejourney\.com\/(#[\w-]+)\)/g)) {
        assert.ok(article[2].includes(`href="${target}"`), target);
      }
      if (guide === 'people') {
        for (const topic of ['grid','columns','form','edit-row','form-preview','content-tree','media-details','mail-columns']) {
          const image = `help/images/${lang}-${topic}.webp`;
          assert.ok(source.includes(`(https://back.alchimiejourney.com/${image})`), image);
          assert.ok(article[2].includes(`<img src="/${image}" alt="`), image);
          assert.deepEqual(await readFile(resolve(admin,image)), await readFile(resolve(__dirname,'../docs',image)));
        }
      }
    }
  }
});

test('the panel ships its scripts and every imported feature module', async () => {
  const html = await readFile(resolve(admin, 'index.html'), 'utf8');
  for (const [, href] of html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)) {
    await readFile(resolve(admin, href.replace(/^\//, '')), 'utf8');
  }
  const files = new Set([...html.matchAll(/<script\b[^>]*\ssrc="([^"]+)"/g)].map(([, src]) =>
    resolve(admin, src.replace(/^\//, ''))));
  assert.ok(files.has(resolve(admin, 'app.js')));
  const dependencies = new Map();
  for (const file of files) {
    const source = await readFile(file, 'utf8');
    const imports = [];
    for (const [, specifier] of source.matchAll(/^import\s+[^;]*?\sfrom\s+['"]([^'"]+)['"]/gm)) {
      assert.match(specifier, /^\.{1,2}\//);
      const imported = resolve(dirname(file), specifier);
      files.add(imported);
      imports.push(imported);
    }
    dependencies.set(file, imports);
  }
  for (const module of ['cms/cms.js', 'cms/catalogue.js', 'cms/catalogue-intro.js', 'cms/media.js', 'cms/request-modules.js', 'cms/request-form-preview.js', 'request-modules.js', 'media-properties.js', 'inbox/submissions.js', 'inbox/replies.js', 'marketing/workspace.js',
    'auth/password-manager.js', 'mail/composer.js', 'mail/email-editor.js', 'media-library.js', 'email-html.mjs', 'help.js']) {
    assert.ok(files.has(resolve(admin, module)), 'Missing panel entry point: ' + module);
  }

  for (const [module, forbidden] of [
    ['cms/cms.js', ['marketing', 'inbox', 'mail']], ['cms/catalogue.js', ['marketing', 'inbox', 'mail']],
    ['marketing/workspace.js', ['cms', 'inbox']], ['inbox/replies.js', ['marketing', 'cms']]
  ]) {
    const reachable = new Set([resolve(admin, module)]);
    for (const file of reachable) {
      for (const dependency of dependencies.get(file)) {
        assert.ok(!forbidden.some(dir => dependency.startsWith(resolve(admin, dir) + '/')), module + ' imports ' + dependency);
        reachable.add(dependency);
      }
    }
  }
});

test('the inbox displays saved question and option labels in the editor’s language', async t => {
  const { moduleAnswers, submissionType } = await import('../dist/admin/inbox/submissions.js');
  global.document = {
    documentElement: { lang: 'it' },
    createElement() {
      return {children:[], append(...nodes) { this.children.push(...nodes); }};
    }
  };
  t.after(() => { delete global.document; });
  const translate = key => ({yes:'Sì',no:'No',Enquiry:'Richiesta'}[key]);
  const row = {lang:'en', module_title:{en:'Visit',it:'Visita'}, module_answers:[
    {id:'time',type:'select',en:{label:'Time'},it:{label:'Orario'},value:'morning',option:{id:'morning',en:'Morning',it:'Mattina'}},
    {id:'contact',type:'checkbox',en:{label:'Phone'},it:{label:'Telefono'},value:false},
    {id:'note',type:'textarea',en:{label:'Note'},it:{label:'Nota'},value:'<b>My note</b>'}
  ]};
  assert.equal(submissionType(row,translate),'Visita');
  assert.deepEqual(moduleAnswers(row,translate).children.map(node => node.textContent),
    ['Orario','Mattina','Telefono','No','Nota','<b>My note</b>']);
  const original = {source:'Enquiry',lang:'it'};
  assert.equal(submissionType(original,translate),'Richiesta');
  assert.equal(moduleAnswers(original,translate),null);
});
