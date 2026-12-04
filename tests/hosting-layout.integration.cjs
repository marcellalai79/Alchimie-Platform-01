// Run against the build artifact, where Firebase resolves each browser import.
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { resolve, dirname } = require('node:path');
const { test } = require('node:test');

const admin = resolve(__dirname, '../dist/admin');

test('the panel ships its scripts and every imported feature module', async () => {
  const html = await readFile(resolve(admin, 'index.html'), 'utf8');
  const files = new Set([...html.matchAll(/<script\b[^>]*\ssrc="([^"]+)"/g)].map(([, src]) =>
    resolve(admin, src.replace(/^\//, ''))));
  assert.ok(files.has(resolve(admin, 'app.js')));
  for (const file of files) {
    const source = await readFile(file, 'utf8');
    for (const [, specifier] of source.matchAll(/^import\s+[^;]*?\sfrom\s+['"]([^'"]+)['"]/gm)) {
      assert.match(specifier, /^\.{1,2}\//);
      files.add(resolve(dirname(file), specifier));
    }
  }
  for (const module of ['cms/cms.js', 'inbox/submissions.js', 'catalog/editor.js', 'auth/password-manager.js', 'mail/mail.js']) {
    assert.ok(files.has(resolve(admin, module)), 'Missing panel entry point: ' + module);
  }
});
