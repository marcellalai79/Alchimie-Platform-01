import { canonicalJson } from './book-revision.mjs';
import { publishedLayout, stationaryIds, withGridDefaults } from './block-state.mjs';

export const versionKey = row => row.kind + '/' + row.item_key;

export function readVersionIndex(manifest) {
  const versions = manifest?.cmsVersions;
  if (!versions || typeof versions !== 'object' || Array.isArray(versions) ||
      !Object.hasOwn(versions, 'book/book') || Object.values(versions).some(v => !Number.isSafeInteger(v) || v < 1)) return null;
  return versions;
}

const routes = {home:'/',journal:'/journal/',book:'/book/',offers:'/offers/'};

export function layoutDocument(doc, layout) {
  if (!publishedLayout(doc,layout)) return null;
  if (layout === 'journal') {
    const journal = {journalOrder:doc.journalOrder ?? 20};
    if (doc.journalBlocks) journal.journalBlocks = doc.journalBlocks;
    for (const lang of ['en','it']) journal[lang] = {
      journalTitle:doc[lang]?.journalTitle ?? doc[lang]?.navJournal,
      journalDescription:doc[lang]?.journalDescription ?? doc[lang]?.journalMeta
    };
    return journal;
  }
  if (layout !== 'home') return doc;
  const home = {...doc};
  for (const field of ['journalOrder','journalBlocks','journalWithdrawn','homeWithdrawn']) delete home[field];
  for (const lang of ['en','it']) {
    home[lang] = {...doc[lang]};
    delete home[lang].journalTitle; delete home[lang].journalDescription;
  }
  return home;
}

export function hiddenEdition(edition, layout) {
  return edition.withdrawn || (layout === 'home' && edition.homeWithdrawn) ||
    (layout === 'journal' && edition.journalWithdrawn) || false;
}

export function editionState(row, index, withdrawnRoutes = []) {
  const layout = row.layout || row.kind;
  const offersWithdrawn = layout === 'offer' && withdrawnRoutes.includes('/offers/');
  const live = index === null ? undefined : offersWithdrawn ? null : index[versionKey(row)] ?? null;
  const published = layoutDocument(row.published, layout);
  const draft = comparable(layoutDocument(row.draft,layout)) !== comparable(published);
  let publication;
  if (live === undefined) publication = 'unknown';
  else if (offersWithdrawn && published) publication = 'offersWithdrawn';
  else if (published) publication = row.publication_version === live ? 'live' : 'pending';
  else if (row.published && (live === row.publication_version || withdrawnRoutes.includes(routes[layout]))) publication = 'absent';
  else if (live !== null) publication = 'pendingRemoval';
  else publication = 'absent';
  return { live, draft, publication };
}

const blockFields = new Set(['blocks','journalBlocks']);
function comparable(doc) {
  if (!doc) return null;
  const copy = {...doc};
  for (const key of blockFields) if (copy[key]) copy[key] = copy[key].map(withGridDefaults);
  return canonicalJson(copy);
}

function fieldChanges(before, after, lang, path = [], changes = []) {
  if (before === after) return changes;
  const objects = [before, after].filter(v => v != null);
  if (objects.length && objects.every(v => typeof v === 'object')) {
    const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
    for (const key of keys) {
      if ((key === 'en' || key === 'it') && key !== lang) continue;
      if (!path.length && blockFields.has(key)) continue;
      fieldChanges(before?.[key], after?.[key], lang, [...path, key], changes);
    }
  } else changes.push({ path, before, after });
  return changes;
}

function blocksById(blocks) {
  const groups = new Map(), entries = new Map();
  for (const block of blocks) {
    const parent = block.parentId ?? null;
    if (!groups.has(parent)) groups.set(parent,[]);
    const position = groups.get(parent).push(block.id);
    entries.set(block.id,{block,parent,position});
  }
  return {groups,entries};
}

export function compareDocuments(before, after, lang) {
  const fields = fieldChanges(before, after, lang);
  const blocks = [];
  for (const group of blockFields) {
    const {entries:left,groups:previous} = blocksById(before?.[group] ?? []);
    const {entries:right,groups:currentGroups} = blocksById(after?.[group] ?? []);
    const stationary = new Set();
    for (const [parent,ids] of previous) {
      for (const id of stationaryIds(ids,currentGroups.get(parent) ?? [])) stationary.add(id);
    }
    for (const id of new Set([...right.keys(), ...left.keys()])) {
      const first = left.get(id), second = right.get(id);
      const old = first?.block, current = second?.block;
      const added = !first, removed = !second;
      const changes = added || removed ? fieldChanges(old,current,lang) :
        fieldChanges(withGridDefaults(old),withGridDefaults(current),lang);
      const items = changes.filter(change => !['id','type','parentId'].includes(change.path[0]));
      const moved = !added && !removed && !stationary.has(id);
      if (added || removed || moved || items.length || old.type !== current.type) {
        blocks.push({ id, group, type: current?.type || old.type, before: first?.position, after: second?.position,
          beforeParent:first?.parent, afterParent:second?.parent,
          added, removed, moved, modified: !added && !removed && (items.length > 0 || old.type !== current.type), fields: items });
      }
    }
  }
  return { fields, blocks };
}
