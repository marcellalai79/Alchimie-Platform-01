import { element as el, button, field, select } from '../dom.js';
import { cmsTree, contentId, defaultParent, itemOrder, menuRoot } from '../cms-tree.mjs';
import { blockTree } from '../block-tree.mjs';
import { templateSections, templateBlocks } from '../template-sections.mjs';
import { blockStatus } from './block-state.mjs';
import { blockIdentity, blockSearchText } from './block-identity.js';
import { withActionIcon } from '../action-icon.js';

const word = (lang, en, it) => lang === 'it' ? it : en;
const fixed = kind => ['home','journal','offers','book'].includes(kind);

function blocks(doc, kind) {
  if (!doc) return [];
  return templateSections[kind] ? templateBlocks(doc,kind) : doc.blocks || [];
}

export function blockPreviewButton(blockId, owner, label, t, onPreview, edition) {
  const caption = [t('previewAction'),edition].filter(Boolean).join(' · ');
  const control = withActionIcon(button(caption,event => onPreview(blockId,event.currentTarget)), 'preview');
  control.dataset.action = 'previewBlock';
  control.dataset.previewBlock = blockId;
  control.dataset.blockOwner = owner;
  control.name = 'preview-block-' + owner + '#' + blockId;
  control.setAttribute('aria-label',[t('previewBlock'),edition,label].filter(Boolean).join(' · '));
  control.setAttribute('aria-haspopup','dialog');
  return control;
}

export function versionBlocks(doc, kind, {lang, t, owner, expanded, onToggle, onPreview, disabled}) {
  const items = blocks(doc,kind);
  if (!Array.isArray(items) || !items.length) return null;
  const details = el('details',undefined,'edition-blocks');
  const summary = el('summary',word(lang,'Blocks','Blocchi') + ' (' + items.length + ')');
  details.append(summary);
  function list(nodes) {
    const group = el('ul');
    for (const {block,children} of nodes) {
      const {label,type,excerpt} = blockIdentity(block,kind,doc,lang,t);
      const item = el('li');
      item.dataset.blockId = block.id;
      const line = el('div', undefined, 'edition-block-line');
      const identity = el('div', undefined, 'edition-block-identity');
      identity.append(withActionIcon(el('span',type,'cms-block-type'),'block-' + block.type));
      if (label !== type) identity.append(el('strong',label));
      if (excerpt) identity.append(el('small',excerpt,'cms-block-excerpt'));
      const preview = blockPreviewButton(block.id,owner,label,t,onPreview);
      preview.disabled = disabled;
      line.append(identity,preview);
      item.append(line);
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

export function contentTreeList({ rows, lang, t, title, contentRow, openBlock, previewBlock, expanded, filters }) {
  const section = el('div', undefined, 'cms-tree-browser');
  const controls = el('div', undefined, 'cms-tree-filter');
  const search = el('input');
  search.type = 'search';
  search.value = filters.query;
  const clear = button(word(lang,'Clear filters','Cancella filtri'), () => {
    search.value = '';
    typeSelect.value = '';
    filter();
    search.focus();
  }, 'quiet');
  const results = el('p', undefined, 'cms-tree-result-status meta');
  results.setAttribute('role','status');
  const list = el('ul', undefined, 'cms-site-tree');
  list.id = 'cms-content-results';
  list.setAttribute('aria-label', word(lang,'Site content','Contenuti del sito'));
  search.setAttribute('aria-controls',list.id);
  section.append(controls,results,list);

  const types = new Map();
  const normalize = value => value.normalize('NFKD').replace(/\p{M}/gu,'').toLocaleLowerCase(lang).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  function entry({ row, kind, id, children }) {
    const label = kind === 'journal' ? t('journal') : title(row);
    const draft = blocks(row.draft,kind);
    const published = blocks(row.published,kind);
    function blockEntry({block,children:sub}) {
      const {native,label,type,excerpt} = blockIdentity(block,kind,row.draft,lang,t);
      types.set(block.type,type);
      function build() {
        const rowEl = el('div', undefined, 'cms-tree-block');
        const text = el('div',undefined,'cms-block-identity');
        const heading = el('strong',label,'cms-block-title');
        if (type !== label) {
          text.append(withActionIcon(el('small',type,'cms-block-type'),'block-' + block.type));
        } else withActionIcon(heading,'block-' + block.type);
        text.append(heading);
        if (excerpt && excerpt !== label) text.append(el('small',excerpt,'cms-block-excerpt'));
        text.append(el('small',t(blockStatus(block,row.draft,row.published,draft,published,native,kind)),'meta cms-block-state'));
        const edit = withActionIcon(button(t('edit'),() => openBlock(row,kind,block.id)), 'edit');
        edit.dataset.editBlock = block.id;
        edit.dataset.blockOwner = id;
        edit.setAttribute('aria-label',t('edit') + ' · ' + label);
        const actions = el('div',undefined,'cms-tree-block-actions');
        actions.append(edit,blockPreviewButton(block.id,id,label,t,(blockId,trigger) => previewBlock(row,kind,blockId,trigger)));
        rowEl.append(text,actions);
        return rowEl;
      }
      return {id:id+'#'+block.id,label,pathLabel:normalize(label),blockType:block.type,build,children:sub.map(blockEntry),
        keywords:normalize([word(lang,'block blocks','blocco blocchi'),type,label,excerpt,block.id,block.moduleKey,
          blockSearchText(block,kind,row.draft)].join(' '))};
    }
    const titles = ['en','it'].map(code => {
      const copy = row.draft[code] || {};
      return kind === 'journal' ? (copy.journalTitle || copy.navJournal) : (copy.pageTitle || copy.title);
    });
    const pathLabel = normalize([label,...titles].join(' '));
    const blockCount = kind === 'page' || templateSections[kind] ? draft.length : undefined;
    return {id,label,pathLabel,build:() => contentRow(row,kind,blockCount),
      children:[...children.map(entry),...blockTree(draft).map(blockEntry)],
      keywords:normalize([pathLabel,t(kind),row.item_key,row.draft.slug].join(' '))};
  }
  const roots = cmsTree(rows).map(entry);
  const typeOptions = [...types].sort((a,b) => a[1].localeCompare(b[1],lang));
  const typeSelect = select('blockTypeFilter',types.has(filters.type) ? filters.type : '',
    [['',word(lang,'All types','Tutti i tipi')],...typeOptions]);
  typeSelect.setAttribute('aria-controls',list.id);
  controls.append(field(word(lang,'Search pages and blocks','Cerca pagine e blocchi'),search),
    field(word(lang,'Block type','Tipo di blocco'),typeSelect),clear);
  const foldedResults = new Set();
  let filtering = false;
  function branch(node) {
    const item = el('li');
    const line = el('div', undefined, 'cms-tree-row');
    line.toggleAttribute('data-search-match',filtering && node.matchesQuery);
    const children = filtering ? node.children.filter(child => child.inResults) : node.children;
    if (!node.row?.isConnected) node.row = node.build();
    if (!children.length) {
      line.classList.add('cms-tree-leaf');
      line.append(node.row);
      item.append(line);
      return item;
    }
    const toggle = button('',() => {
      const state = filtering ? foldedResults : expanded;
      if (state.has(node.id)) state.delete(node.id); else state.add(node.id);
      update();
    },'cms-tree-toggle');
    const nested = el('ul');
    toggle.setAttribute('aria-label',node.label);
    function update() {
      const show = filtering ? !foldedResults.has(node.id) : expanded.has(node.id);
      toggle.textContent = show ? '▾' : '▸';
      toggle.setAttribute('aria-expanded',String(show));
      nested.hidden = !show;
      if (show && !nested.childElementCount) nested.append(...children.map(branch));
    }
    line.append(toggle,node.row);
    item.append(line,nested);
    update();
    return item;
  }
  function filter() {
    filters.query = search.value;
    filters.type = typeSelect.value;
    const words = normalize(search.value).split(' ').filter(Boolean);
    filtering = Boolean(words.length || filters.type);
    foldedResults.clear();
    let count = 0;
    function matches(node, path) {
      const context = path + ' ' + node.keywords;
      const ownMatch = filters.type ? node.blockType === filters.type : words.some(term => node.keywords.includes(term));
      const direct = ownMatch && words.every(term => context.includes(term));
      node.matchesQuery = direct;
      if (direct) count++;
      let visible = direct;
      for (const child of node.children) {
        if (matches(child,path + ' ' + node.pathLabel)) visible = true;
      }
      node.inResults = visible;
      return visible;
    }
    const visible = filtering ? roots.filter(node => matches(node,'')) : roots;
    clear.hidden = !search.value && !typeSelect.value;
    results.textContent = !filtering ? '' : count
      ? count + ' ' + (count === 1 ? word(lang,'result','risultato') : word(lang,'results','risultati'))
      : word(lang,'No results. Try a different name or block type.','Nessun risultato. Prova un altro nome o tipo di blocco.');
    list.replaceChildren(...visible.map(branch));
  }
  search.addEventListener('input',filter);
  typeSelect.addEventListener('change',filter);
  search.addEventListener('keydown',event => {
    if (event.key === 'Escape' && !clear.hidden) { event.preventDefault(); clear.click(); }
  });
  filter();
  return section;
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
