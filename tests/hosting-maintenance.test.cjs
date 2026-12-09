const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { copyFile, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { test } = require('node:test');
const { promisify } = require('node:util');
const { runInNewContext } = require('node:vm');

const repo = resolve(__dirname, '..');

test('maintenance replaces the entire public release and leaves the separate admin site available', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'alchimie-maintenance-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const output = join(dir, 'dist/hosting');
  await mkdir(join(dir, 'scripts'));
  await Promise.all(['apps', 'shared', 'supabase', 'scripts/hosting'].map(name =>
    symlink(join(repo, name), join(dir, name), 'dir')));
  await copyFile(join(repo, 'scripts/build-hosting.mjs'), join(dir, 'scripts/build-hosting.mjs'));
  await writeFile(join(dir, 'site-visibility.json'), JSON.stringify({maintenance:true}));
  await mkdir(join(output, 'media'), {recursive:true});
  await writeFile(join(output, 'media', 'previous-cover.jpg'), 'withdrawn cover');
  await mkdir(join(dir, 'dist/admin'), {recursive:true});
  await writeFile(join(dir, 'dist/admin/index.html'), 'existing administration');
  const env = {...process.env, GITHUB_SHA:'release-sha', SUPABASE_URL:'', SUPABASE_PUBLISHABLE_KEY:'', SUPABASE_ANON_KEY:''};
  await promisify(execFile)(process.execPath, ['scripts/build-hosting.mjs', '--public', '--require-config', '--sync-cms', '--sync-media'], {cwd:dir, env});
  assert.deepEqual((await readdir(output)).sort(), ['404.html', 'index.html', 'media-release.json', 'sw.js']);
  const home = await readFile(join(output, 'index.html'), 'utf8');
  assert.equal(await readFile(join(output, '404.html'), 'utf8'), home);
  assert.match(home, /temporaneamente in manutenzione/);
  assert.match(home, /lang="en">The site is temporarily under maintenance/);
  assert.doesNotMatch(home, /supabase|alchimie-config|https?:\/\//i);
  assert.deepEqual(JSON.parse(await readFile(join(output, 'media-release.json'), 'utf8')), {maintenance:true, release:'release-sha'});
  assert.equal(await readFile(join(dir, 'dist/admin/index.html'), 'utf8'), 'existing administration');
  await symlink(join(repo, 'docs'), join(dir, 'docs'), 'dir');
  await promisify(execFile)(process.execPath, ['scripts/build-hosting.mjs', '--admin'], {cwd:dir, env});
  const adminConfig = {window:{}};
  runInNewContext(await readFile(join(dir, 'dist/admin/alchimie-config.js'), 'utf8'), adminConfig);
  assert.equal(adminConfig.window.AlchimieConfig.siteMaintenance, true);
});

test('the maintenance service worker removes cached public editions on activation', async () => {
  const remaining = new Set(['alchimie-v1', 'alchimie-phase-one-v1', 'alchimie-navigation-old-revision', 'other-app']);
  const handlers = {};
  let claimed = false;
  const self = {addEventListener:(type,handler) => { handlers[type] = handler; }, clients:{claim() { claimed = true; }}};
  const caches = {keys:async () => [...remaining], delete:async key => remaining.delete(key)};
  runInNewContext(await readFile(join(repo, 'apps/web/maintenance/sw.js'), 'utf8'), {self, caches});
  let activated;
  handlers.activate({waitUntil(task) { activated = task; }});
  await activated;
  assert.deepEqual([...remaining], ['other-app']);
  assert.ok(claimed);
  assert.equal(handlers.fetch, undefined);
});
