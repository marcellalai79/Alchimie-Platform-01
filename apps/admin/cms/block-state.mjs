import { canonicalJson } from './book-revision.mjs';

const shared = {
  home:{hero:['image'],founder:['founderImage']}, offers:{founder:['founderImage']},
  book:{cover:['image','coverSize']}, article:{lead:['image']}
};
export function publishedLayout(document, layout) {
  if (!document) return false;
  const flag = {home:'homeWithdrawn', journal:'journalWithdrawn', book:'withdrawn', offers:'withdrawn'}[layout];
  return !flag || document[flag] !== true;
}

export function withGridDefaults(block) {
  return { ...block, gridSpan:block.gridSpan ?? 12, newRow:block.newRow ?? false };
}

function snapshot(block, doc, section, layout) {
  const data = { ...withGridDefaults(block), parentId:block.parentId ?? null };
  if (block.type !== 'section' || !section) return data;
  for (const lang of ['en','it']) {
    const text = doc[lang] || {};
    data[lang] = Object.fromEntries(section.fields.map(field => {
      const legacy = {journalTitle:'navJournal',journalDescription:'journalMeta'}[field];
      return [field,text[field] ?? (legacy ? text[legacy] : undefined)];
    }));
  }
  for (const field of shared[layout]?.[block.id] || []) data[field] = doc[field];
  return data;
}

// An insertion shifts the following indexes without moving those blocks. Find
// an ordered subsequence shared by both lists to identify actual reorderings.
export function stationaryIds(left, right) {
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

export function blockStatus(block, draft, published, draftBlocks, liveBlocks, section, layout) {
  const live = liveBlocks.find(item => item.id === block.id);
  if (!live || !publishedLayout(published,layout)) return 'draft';
  if (canonicalJson(snapshot(block,draft,section,layout)) !== canonicalJson(snapshot(live,published,section,layout))) return 'changedDraft';
  const siblings = list => list.filter(item => (item.parentId ?? null) === (block.parentId ?? null)).map(item => item.id);
  const stationary = stationaryIds(siblings(liveBlocks),siblings(draftBlocks));
  return stationary.has(block.id) ? 'published' : 'changedDraft';
}
