// Older compositions are flat: a missing parentId is the same as a null parentId.
export function blockTree(blocks) {
  if (!Array.isArray(blocks)) throw new TypeError('Expected a block list');
  const nodes = new Map();
  for (const block of blocks) {
    const id = block?.id;
    if (typeof id !== 'string' || id.length > 96 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || nodes.has(id)) {
      throw new TypeError('Invalid or duplicate block ID');
    }
    if (Object.hasOwn(block, 'gridSpan') && (!Number.isInteger(block.gridSpan) || block.gridSpan < 1 || block.gridSpan > 12)) {
      throw new TypeError('Invalid column width for block ' + id);
    }
    if (Object.hasOwn(block, 'newRow') && typeof block.newRow !== 'boolean') {
      throw new TypeError('Invalid row break for block ' + id);
    }
    nodes.set(id, { block, children: [], depth: 0 });
  }
  const roots = [];
  for (const node of nodes.values()) {
    const parentId = node.block.parentId;
    if (parentId == null) roots.push(node);
    else {
      const parent = nodes.get(parentId);
      if (!parent) throw new TypeError('Missing parent for block ' + node.block.id);
      parent.children.push(node);
    }
  }
  let count = 0;
  for (const node of walk(roots)) {
    count++;
    for (const child of node.children) child.depth = node.depth + 1;
  }
  // Every block has at most one parent. Any unreachable nodes belong to, or
  // descend from, a cycle. This also catches self-parenting and rootless cycles.
  if (count !== nodes.size) throw new TypeError('Cycle in block hierarchy');
  return roots;
}

function* walk(nodes) {
  for (const node of nodes) {
    yield node;
    yield* walk(node.children);
  }
}

export function orderedBlocks(blocks) {
  return Array.from(walk(blockTree(blocks)), node => node.block);
}

export function subtreeIds(blocks, id) {
  for (const node of walk(blockTree(blocks))) {
    if (node.block.id === id) return new Set(Array.from(walk([node]), child => child.block.id));
  }
  throw new TypeError('Unknown block ' + id);
}

// Place the subtree before a sibling under its new parent (or last in that
// group). Only the moved block changes parent; its children's links stay valid.
export function moveBlock(blocks, id, parentId = null, beforeId = null) {
  const descendants = subtreeIds(blocks, id);
  if (descendants.has(parentId)) throw new TypeError('Cannot move a block under its descendant');
  const current = blocks.find(block => block.id === id);
  if (beforeId !== null) {
    const before = blocks.find(block => block.id === beforeId);
    if (!before || (before.parentId ?? null) !== parentId) throw new TypeError('Invalid destination sibling');
    if (before === current) return orderedBlocks(blocks);
  }
  const result = blocks.filter(block => block !== current);
  const position = beforeId === null ? result.length : result.findIndex(block => block.id === beforeId);
  const moved = (current.parentId ?? null) === parentId ? current : { ...current, parentId };
  result.splice(position, 0, moved);
  return orderedBlocks(result);
}
