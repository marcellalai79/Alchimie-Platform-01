import { canonicalJson } from './book-revision.mjs';

export const versionKey = row => row.kind + '/' + row.item_key;

export function readVersionIndex(manifest) {
  const versions = manifest?.cmsVersions;
  if (!versions || typeof versions !== 'object' || Array.isArray(versions) ||
      !Object.hasOwn(versions, 'book/book') || Object.values(versions).some(v => !Number.isSafeInteger(v) || v < 1)) return null;
  return versions;
}

export function editionState(row, index) {
  const live = index === null ? undefined : index[versionKey(row)] ?? null;
  const draft = canonicalJson(row.draft) !== canonicalJson(row.published);
  let publication;
  if (live === undefined) publication = 'unknown';
  else if (row.published) publication = row.publication_version === live ? 'live' : 'pending';
  else if (live !== null) publication = 'pendingRemoval';
  else publication = 'absent';
  return { live, draft, publication };
}

// An insertion shifts the following indexes without moving those blocks. Find
// an ordered subsequence shared by both lists to identify actual reorderings.
function stationaryIds(left, right) {
  const grid = Array.from({length: left.length + 1}, () => new Uint16Array(right.length + 1));
  for (let i = left.length - 1; i >= 0; i--) {
    for (let j = right.length - 1; j >= 0; j--) {
      grid[i][j] = left[i] === right[j] ? 1 + grid[i + 1][j + 1] : Math.max(grid[i + 1][j], grid[i][j + 1]);
    }
  }
  const ids = new Set();
  for (let i = 0, j = 0; i < left.length && j < right.length;) {
    if (left[i] === right[j]) { ids.add(left[i]); i++; j++; }
    else if (grid[i + 1][j] >= grid[i][j + 1]) i++;
    else j++;
  }
  return ids;
}

const blockFields = new Set(['blocks','journalBlocks']);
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
  return new Map(blocks.map((block, position) => [block.id, { block, position: position + 1 }]));
}

export function compareDocuments(before, after, lang) {
  const fields = fieldChanges(before, after, lang);
  const blocks = [];
  for (const group of blockFields) {
    const left = blocksById(before?.[group] ?? []);
    const right = blocksById(after?.[group] ?? []);
    const stationary = stationaryIds([...left.keys()], [...right.keys()]);
    for (const id of new Set([...right.keys(), ...left.keys()])) {
      const first = left.get(id), second = right.get(id);
      const old = first?.block, current = second?.block;
      const items = fieldChanges(old, current, lang).filter(change => change.path[0] !== 'id' && change.path[0] !== 'type');
      const added = !first, removed = !second;
      const moved = !added && !removed && !stationary.has(id);
      if (added || removed || moved || items.length || old.type !== current.type) {
        blocks.push({ id, group, type: current?.type || old.type, before: first?.position, after: second?.position,
          added, removed, moved, modified: !added && !removed && (items.length > 0 || old.type !== current.type), fields: items });
      }
    }
  }
  return { fields, blocks };
}
