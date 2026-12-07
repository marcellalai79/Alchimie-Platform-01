// The recovery copy stays in this tab, scoped to the Supabase project and authenticated user.
import { canonicalJson } from './book-revision.mjs';

export function recoveryStore(storage, scope) {
  const prefix = 'alchimie-cms-draft:' + scope + ':';
  return {
    entries() {
      if (!storage || !scope) return [];
      const rows = [];
      try {
        for (let i = 0; i < storage.length; i++) {
          const key = storage.key(i);
          if (!key?.startsWith(prefix)) continue;
          try {
            const row = JSON.parse(storage.getItem(key));
            if (row?.draft && typeof row.item_key === 'string' && key === prefix + row.kind + ':' + row.item_key)
              rows.push(row);
          } catch { /* A damaged entry does not hide other recovery copies. */ }
        }
      } catch { /* Private browsing can disable storage. */ }
      return rows;
    },
    put(row) {
      if (!storage || !scope) return false;
      try {
        storage.setItem(prefix + row.kind + ':' + row.item_key, JSON.stringify({
          kind:row.kind, item_key:row.item_key, revision:row.revision, draft:row.draft
        }));
        return true;
      } catch { return false; }
    },
    remove(row) {
      try { storage?.removeItem(prefix + row.kind + ':' + row.item_key); } catch {}
    }
  };
}

// A single writer retains references held by mounted fields. An acknowledgement
// advances the revision without replacing text typed while the request was in flight.
export function draftWriter({ row, store, write, acknowledge, report, delay = 1500 }) {
  let timer, running, active = true, paused = false, conflict = false;
  let generation = 0, stored = false, unsaved = false;
  function schedule() {
    clearTimeout(timer);
    if (active && !paused && !conflict) timer = setTimeout(flush, delay);
  }
  function change() {
    generation++;
    unsaved = true;
    stored = store.put(row);
    report(conflict ? 'draftCollision' : stored ? 'draftOnDevice' : 'draftPending');
    schedule();
  }
  async function flush() {
    if (!active || paused || running || conflict || !unsaved) return;
    clearTimeout(timer);
    const sent = generation, document = structuredClone(row.draft);
    report('draftSyncing');
    running = Promise.resolve().then(() => write(document, row.revision)).then(saved => {
      if (!active) return;
      row.revision = saved.revision;
      acknowledge(saved, sent === generation);
      if (sent === generation) {
        unsaved = false;
        store.remove(row);
        report('draftSynced');
      } else {
        stored = store.put(row);
        schedule();
      }
    }).catch(error => {
      if (!active) return;
      conflict = error.status === 409 || error.code === 'PT409';
      report(conflict ? 'draftCollision' : stored ? 'draftRetryStored' : 'draftRetry', error);
    }).finally(() => { running = undefined; });
    await running;
  }
  return {
    change, flush,
    async pause() { paused = true; clearTimeout(timer); await running; },
    resume() { paused = false; if (unsaved) schedule(); },
    restore(local) {
      if (row.revision && canonicalJson(row.draft) === canonicalJson(local.draft)) { store.remove(row); return false; }
      conflict = row.revision !== local.revision;
      row.draft = local.draft;
      if (conflict) {
        // Preserve the local base revision through a second reload.
        row.revision = local.revision;
      }
      change();
      return true;
    },
    get conflict() { return conflict; },
    get recoverable() { return stored; },
    collision() { conflict = true; change(); },
    dispose() { active = false; clearTimeout(timer); },
    clear() { store.remove(row); }
  };
}
