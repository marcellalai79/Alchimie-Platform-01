// Fixed pages have stable public routes. Offers and stories created before the
// tree was introduced inherit the section that already displays them.
export const menuRoot = 'menu';
const defaultOrder = { home: 0, offers: 10, journal: 20, book: 30 };

export function contentId(row, kind = row.kind) {
  return Object.hasOwn(defaultOrder, kind) ? kind : kind + '/' + row.item_key;
}

export function defaultParent(kind) {
  if (kind === 'offer') return 'offers';
  if (kind === 'article') return 'journal';
  return menuRoot;
}

export function itemOrder(doc, kind, parent) {
  const value = kind === 'journal' ? doc.journalOrder : doc.order;
  return value ?? defaultOrder[kind] ?? (parent === menuRoot ? 40 : 0);
}

export function cmsTree(rows, edition = 'draft') {
  const nodes = new Map(), roots = [];
  for (const row of rows) {
    const doc = row[edition];
    if (!doc || row.archived || row.kind === 'page_redirect') continue;
    for (const kind of row.kind === 'home' ? ['home', 'journal'] : [row.kind]) {
      const fixed = Object.hasOwn(defaultOrder, kind);
      const parent = fixed ? menuRoot : (doc.treeParent ?? defaultParent(kind));
      const id = contentId(row, kind);
      nodes.set(id, { id, kind, row, parent, order: itemOrder(doc,kind,parent), children:[] });
    }
  }
  for (const node of nodes.values()) {
    if (node.parent === menuRoot) roots.push(node);
    else if (nodes.has(node.parent)) nodes.get(node.parent).children.push(node);
    // A withdrawn ancestor hides this branch from the public menu. On the admin
    // side a recoverable draft with a missing parent must remain editable.
    else if (edition === 'draft') roots.push(node);
  }
  const compare = (a,b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  for (const node of nodes.values()) node.children.sort(compare);
  return roots.sort(compare);
}
