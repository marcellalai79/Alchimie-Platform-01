import { element as el, button, field, select } from '../dom.js';
import { cmsTree, contentId, defaultParent, itemOrder, menuRoot } from '../cms-tree.mjs';
import { blockTree } from '../block-tree.mjs';
import { templateSections, templateBlocks } from '../template-sections.mjs';
import { plainText } from '../rich-text.mjs';
import { blockStatus } from './block-state.mjs';

const blockTypes = {text:'pageText', image:'pageImage', 'image-text':'pageImageText', quote:'pageQuote', button:'pageButton','request-form':'pageRequestForm'};
const word = (lang, en, it) => lang === 'it' ? it : en;
const fixed = kind => ['home','journal','offers','book'].includes(kind);

function blocks(doc, kind) {
  if (!doc) return [];
  return templateSections[kind] ? templateBlocks(doc,kind) : doc.blocks || [];
}

function describeBlock(block, kind, lang, t) {
  const native = block.type === 'section' && templateSections[kind]?.find(section => section.id === block.id);
  const copy = block[lang] || {};
  const label = block.type === 'request-form' && block.moduleKey ? t('pageRequestForm') + ' · ' + block.moduleKey :
    native?.[lang] || plainText(copy.label || copy.body || copy.alt || '').slice(0,75) || t(blockTypes[block.type]);
  return {native,label};
}

export function versionBlocks(doc, kind, {lang, t, expanded, onToggle}) {
  const items = blocks(doc,kind);
  if (!Array.isArray(items) || !items.length) return null;
  const details = el('details',undefined,'edition-blocks');
  const summary = el('summary',word(lang,'Blocks','Blocchi') + ' (' + items.length + ')');
  details.append(summary);
  function list(nodes) {
    const group = el('ul');
    for (const {block,children} of nodes) {
      const {label} = describeBlock(block,kind,lang,t);
      const item = el('li');
      item.dataset.blockId = block.id;
      item.append(el('span',word(lang,'Block','Blocco'),'meta'),' · ' + label);
      if (children.length) item.append(list(children));
      group.append(item);
    }
    return group;
  }
  function showBlocks() {
    if (details.childElementCount > 1) return;
    try { details.append(list(blockTree(items))); }
    catch {
      details.append(el('p',word(lang,'Block hierarchy unavailable.','Struttura dei blocchi non disponibile.'),'meta'));
    }
  }
  let wasOpen = Boolean(expanded);
  details.open = wasOpen;
  if (details.open) showBlocks();
  details.addEventListener('toggle',() => {
    if (!details.isConnected || wasOpen === details.open) return;
    wasOpen = details.open;
    if (details.open) showBlocks();
    onToggle(details.open);
  });
  return details;
}

export function contentTreeList({ rows, lang, t, title, contentRow, openBlock, expanded }) {
  const roots = cmsTree(rows);
  const list = el('ul', undefined, 'cms-site-tree');
  list.setAttribute('aria-label', word(lang,'Site content','Contenuti del sito'));
  function branch(key, label, row, children) {
    const item = el('li');
    const line = el('div', undefined, 'cms-tree-row');
    if (children.length) {
      const toggle = button('', () => {
        if (expanded.has(key)) expanded.delete(key); else expanded.add(key);
        update();
      }, 'cms-tree-toggle');
      const nested = el('ul');
      function update() {
        const show = expanded.has(key);
        toggle.textContent = show ? '▾' : '▸';
        toggle.setAttribute('aria-expanded', String(show));
        toggle.setAttribute('aria-label', label);
        nested.hidden = !show;
        if (show && !nested.childElementCount) nested.append(...children.map(build => build()));
      }
      line.append(toggle, row); item.append(line, nested); update();
    } else { line.classList.add('cms-tree-leaf'); line.append(row); item.append(line); }
    return item;
  }
  function entry(node) {
    const {row, kind, id} = node;
    const label = kind === 'journal' ? t('journal') : title(row);
    const children = node.children.map(child => () => entry(child));
    const published = blocks(row.published,kind);
    const draft = blocks(row.draft,kind);
    function blockEntry({block,children:sub}) {
      const {native,label} = describeBlock(block,kind,lang,t);
      const rowEl = el('div', undefined, 'cms-tree-block');
      const text = el('div');
      text.append(el('strong',label),el('small',t(blockStatus(block,row.draft,row.published,draft,published,native,kind)),'meta'));
      const edit = button(t('edit'), () => openBlock(row,kind,block.id),'quiet');
      edit.dataset.editBlock = block.id;
      edit.setAttribute('aria-label',t('edit') + ' · ' + label);
      rowEl.append(text, edit);
      return branch(id+'#'+block.id,label,rowEl,sub.map(child => () => blockEntry(child)));
    }
    for (const block of blockTree(draft)) children.push(() => blockEntry(block));
    return branch(id, label, contentRow(row,kind), children);
  }
  list.append(...roots.map(entry));
  return list;
}

export function contentPlacement({rows, row, kind, lang, t, title, markDirty}) {
  const wrap = el('fieldset', undefined, 'cms-placement');
  wrap.append(el('legend', word(lang,'Position in the site','Posizione nel sito')));
  const id = contentId(row,kind);
  const root = fixed(kind);
  const options = [[menuRoot, word(lang,'Main menu','Menu principale')]];
  const neighbours = [];
  function visit(nodes, level) {
    for (const node of nodes) {
      if (node.id === id) continue;
      const label = node.kind === 'journal' ? t('journal') : title(node.row);
      neighbours.push({id:node.id, parent:node.parent, order:node.order, label});
      options.push([node.id, '　'.repeat(level) + label]);
      visit(node.children, level+1);
    }
  }
  visit(cmsTree(rows),0);
  const doc = row.draft;
  const parent = select('treeParent', root ? menuRoot : doc.treeParent ?? defaultParent(kind), options);
  parent.disabled = root;
  const position = el('input');
  position.type = 'number'; position.min = '-2147483648'; position.max = '2147483647'; position.step = '1'; position.required = true;
  const key = position.name = kind === 'journal' ? 'journalOrder' : 'order';
  position.value = itemOrder(doc,kind,parent.value);
  const context = el('small',undefined,'hint');
  context.setAttribute('aria-live','polite');
  function showNeighbours() {
    const siblings = neighbours.filter(node => node.parent === parent.value);
    const next = siblings.findIndex(node => node.order > position.valueAsNumber ||
      (node.order === position.valueAsNumber && node.id > id));
    const index = next === -1 ? siblings.length : next;
    const label = node => node.label + ' (' + node.order + ')';
    const before = siblings[index-1], after = siblings[index];
    context.textContent = [
      before && word(lang,'After ','Dopo ') + label(before),
      after && word(lang,'Before ','Prima di ') + label(after)
    ].filter(Boolean).join(' · ');
    context.hidden = !context.textContent || !position.validity.valid;
  }
  parent.addEventListener('change', () => {
    doc.treeParent = parent.value;
    position.value = itemOrder(doc,kind,parent.value);
    showNeighbours();
    markDirty();
  });
  position.addEventListener('input', () => {
    showNeighbours();
    if (position.checkValidity() && Number.isSafeInteger(position.valueAsNumber)) {
      doc[key] = position.valueAsNumber; markDirty();
    }
  });
  const orderField = field(word(lang,'Order among siblings (lowest first)','Ordine tra gli elementi dello stesso livello (dal più basso)'), position);
  showNeighbours();
  orderField.append(context);
  wrap.append(field(word(lang,'Parent','Elemento padre'),parent),orderField);
  return wrap;
}
