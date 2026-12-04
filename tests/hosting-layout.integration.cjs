// Run against the build artifact, where Firebase resolves each browser import.
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { resolve, dirname } = require('node:path');
const { test } = require('node:test');

const admin = resolve(__dirname, '../dist/admin');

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
  for (const module of ['cms/cms.js', 'cms/catalogue.js', 'inbox/submissions.js', 'inbox/replies.js', 'marketing/workspace.js',
    'auth/password-manager.js', 'mail/composer.js', 'mail/email-editor.js', 'mail/media-library.js', 'email-html.mjs']) {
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
