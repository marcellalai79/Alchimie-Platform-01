import { element as el, button, field, select } from '../dom.js';
import { withActionIcon } from '../action-icon.js';
import { releaseStatus } from './site-release.js';
import { draftStorageScope, rpc, publicMedia } from '../api.js';
import { formattedCopy } from '../rich-editor.js';
import { parseRichText, plainText } from '../rich-text.mjs';
import { templateSections, templateBlocks, templateBlockKey } from '../template-sections.mjs';
import { fieldName } from './cms-fields.js';
import { blockPreviewButton, versionBlocks } from './content-tree.js';
import { blockIdentity } from './block-identity.js';
import { publishedLayout } from './block-state.mjs';
import { publishSavedEdition, writeEdition } from './edition-publication.js';
import { reviewWithdrawal, withdrawalImpact } from './page-withdrawal.js';
import { openDraftPreview } from './draft-preview.js';
import { recoveryStore } from './page-drafts.mjs';
import { canonicalJson } from './book-revision.mjs';
import { compareDocuments, editionState, hiddenEdition, layoutDocument, readVersionIndex, versionKey } from './version-diff.mjs';

const words = {
  items: ['Items','Elementi'], article: ['Article','Articolo'], draft: ['Saved draft','Bozza salvata'], live: ['Visible on the website','Visibile sul sito'],
  publish: ['Publish now','Pubblica subito'], unpublish: ['Withdraw from website','Ritira dal sito'], retry: ['Retry delivery','Riprova consegna'],
  preview: ['Preview','Anteprima'], delete: ['Delete permanently','Elimina definitivamente'],
  discard: ['Discard changes','Scarta modifiche'],
  absent: ['Absent from the website','Assente dal sito'], pending: ['Awaiting publication','In attesa di pubblicazione'],
  offersWithdrawn: ['Hidden while the Offers page is withdrawn','Nascosta finché la pagina delle proposte è ritirata'],
  pendingRemoval: ['Awaiting removal','In attesa di ritiro'], unknown: ['Website edition unavailable','Edizione del sito non disponibile'],
  maintenance: ['Hidden while the site is under maintenance','Contenuto nascosto durante la manutenzione del sito'],
  edition: ['Edition','Edizione'], withdrawal: ['Withdrawal','Ritiro'], baseline: ['Start of history','Inizio dello storico'],
  history: ['Publication history','Storico delle pubblicazioni'], compare: ['Compare changes','Confronta le modifiche'],
  before: ['Before','Prima'], after: ['After','Dopo'], none: ['No published content','Nessun contenuto pubblicato'],
  noChanges: ['No changes in this language or in shared settings.','Nessuna modifica in questa lingua o nelle impostazioni condivise.'],
  shared: ['Shared','Condiviso'], empty: ['Empty','Vuoto'], added: ['Added','Aggiunto'], removed: ['Removed','Rimosso'],
  moved: ['Moved','Spostato'], modified: ['Edited','Modificato'], position: ['Position','Posizione'],
  page: ['Page','Pagina'],
  earlier: ['Earlier publication','Pubblicazione precedente'], archived: ['In trash','Nel cestino'],
  noHistory: ['No editions have been published yet.','Nessuna edizione è stata ancora pubblicata.'],
  language: ['Content language','Lingua del contenuto'], comparisonError: ['Could not load the editions.','Impossibile caricare le edizioni.'],
  yes: ['Yes','Sì'], no: ['No','No'], noValue: ['—','—']
};
const types = { text:'pageText', image:'pageImage', 'image-text':'pageImageText', quote:'pageQuote', button:'pageButton', 'request-form':'pageRequestForm' };
const editionMessages = {
  publish: {saved:'publishedCms', conflict:'cmsVersionChanged', invalid:'invalidCms', failure:'cmsPublicationUnconfirmed'},
  unpublish: {saved:'withdrawnCms', conflict:'cmsWithdrawalChanged', invalid:'cmsWithdrawalInvalid', failure:'cmsWithdrawalUnconfirmed'},
  discard: {saved:'discardedSavedDraft', conflict:'draftDiscardChanged', invalid:'draftDiscardUnavailable', failure:'draftDiscardUnconfirmed'}
};
const fieldLabels = { alt:'pageAlt', caption:'pageCaption', attribution:'pageAttribution', href:'pageLinkUrl',
  fit:'pageFit', size:'pageSize', slug:'pageSlug', showInMenu:'pageShowInMenu', gridSpan:'pageGridSpan', newRow:'pageNewRow' };
const empty = 'empty', draft = 'draft';
const releaseUrl = new URL('/media-release.json', publicMedia);

async function fetchIndex() {
  if (globalThis.window?.AlchimieConfig?.siteMaintenance) return {maintenance:true};
  try {
    const response = await fetch(releaseUrl, { credentials:'omit', cache:'no-store', redirect:'error',
      referrerPolicy:'no-referrer', signal:AbortSignal.timeout(15000) });
    if (!response.ok) return null;
    const manifest = await response.json();
    if (manifest?.maintenance === true) return {maintenance:true};
    const versions = readVersionIndex(manifest);
    return versions ? {versions,withdrawnRoutes:Array.isArray(manifest.withdrawnRoutes) ? manifest.withdrawnRoutes : []} : null;
  } catch { return null; }
}

function normaliseTemplate(doc, kind) {
  const scoped = layoutDocument(doc,kind);
  if (!scoped || !templateSections[kind]) return scoped;
  return {...scoped,[templateBlockKey(kind)]:templateBlocks(scoped,kind)};
}

const selectionKey = record => record.layout === 'journal' ? versionKey(record) + '#journal' : versionKey(record);

export function createVersionView(root, { t, language, feedback, handleError }) {
  let records = [], index = null, selected = '', history, documents = {};
  const summaries = new WeakMap();
  const expandedBlocks = new Set();
  let from = empty, to = draft, locale = 'en', pending = false, failed = false;
  let generation = 0, request = 0, timer, writing = false, listing = false;
  let previewDialog, withdrawalDialog;
  const head = el('div',undefined,'section-head');
  const contents = el('div');
  let delivery;
  const w = key => words[key][language() === 'it' ? 1 : 0];
  const row = () => records.find(record => selectionKey(record) === selected);
  const title = record => record.layout === 'journal' ? t('journal') : record.draft[language()]?.title || record.draft.en?.title ||
    (record.kind === 'page' ? record.item_key : t(record.kind));
  const date = value => value ? new Intl.DateTimeFormat(language(), {dateStyle:'medium',timeStyle:'short'}).format(new Date(value)) : '';

  function reset() {
    if (previewDialog?.open) previewDialog.close();
    if (withdrawalDialog?.open) withdrawalDialog.close();
    previewDialog = null;
    withdrawalDialog = null;
    expandedBlocks.clear();
    generation++; request++; clearTimeout(timer);
    delivery?.remove();
    delivery = null;
    head.replaceChildren();
    contents.replaceChildren();
    records = []; history = null; documents = {}; selected = ''; index = null; pending = failed = false;
    locale = language(); from = empty; to = draft; writing = listing = false;
  }

  function stateFor(record) {
    const cached = summaries.get(record);
    if (cached?.index === index && cached.draft === record.draft && cached.published === record.published &&
        cached.version === record.publication_version) return cached.state;
    const state = editionState(record,index?.versions ?? null,index?.withdrawnRoutes);
    if (index?.maintenance) state.publication = 'maintenance';
    summaries.set(record,{index,draft:record.draft,published:record.published,version:record.publication_version,state});
    return state;
  }

  function order() {
    const priority = record => {
      const state = stateFor(record);
      if (['pending','pendingRemoval'].includes(state.publication)) return 0;
      return state.draft && !record.archived ? 1 : 2;
    };
    return [...records].sort((a,b) => priority(a) - priority(b) || title(a).localeCompare(title(b),language()) || versionKey(a).localeCompare(versionKey(b)));
  }

  function pickVersions() {
    const state = stateFor(row());
    const latest = history.versions[0];
    to = state.draft ? draft : latest ? String(latest.version) : empty;
    if (to === draft) from = latest ? String(latest.version) : empty;
    else if (state.live && state.live !== latest?.version && history.versions.some(v => v.version === state.live)) from = String(state.live);
    else from = history.versions[1] ? String(history.versions[1].version) : empty;
  }

  async function getHistory(resetChoice = false) {
    const turn = ++request;
    const record = row();
    if (!record) return;
    const missing = resetChoice ? [] : [...new Set([from,to])].filter(id => /^\d+$/.test(id) && !Object.hasOwn(documents,id));
    pending = true; failed = false; render();
    try {
      const data = await rpc('admin_cms_versions', {item_kind:record.kind,item_key:record.item_key,requested_versions:missing.map(Number)});
      if (turn !== request) return;
      if (!data || !Array.isArray(data.versions)) throw new Error('requestFailed');
      history = data;
      Object.assign(documents,data.documents);
      const latest = data.versions[0];
      if (latest) documents[latest.version] = data.published;
      for (const related of records.filter(item => versionKey(item) === versionKey(record))) {
        Object.assign(related,{draft:data.draft, revision:data.revision, published:data.published, archived:data.archived, publication_version:latest?.version ?? 0});
      }
      if (resetChoice) pickVersions();
      const required = [from,to].filter(id => /^\d+$/.test(id) && !Object.hasOwn(documents,id));
      if (required.some(id => missing.includes(id))) throw new Error('requestFailed');
      if (required.length) return await getHistory();
    } catch (error) {
      if (turn === request) { failed = true; handleError(error); }
    } finally {
      if (turn === request) { pending = false; render(); }
    }
  }

  function watch(turn) {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (turn !== generation) return;
      if (!document.hidden && !writing && !withdrawalDialog?.open && !previewDialog?.open) {
        const next = await fetchIndex();
        if (turn !== generation) return;
        if (!previewDialog?.open && canonicalJson(index) !== canonicalJson(next)) {
          index = next;
          const live = row() && index?.versions?.[versionKey(row())];
          if (live && history && !history.versions.some(item => item.version === live)) await getHistory();
          else render();
        }
      }
      if (turn === generation) watch(turn);
    }, 30000);
  }

  async function load() {
    if (writing || listing) return;
    const turn = ++generation;
    request++; clearTimeout(timer);
    void delivery?.refresh?.();
    listing = true; pending = false; failed = false; render();
    try {
      const [items, versions] = await Promise.all([rpc('admin_list_cms_items'),fetchIndex()]);
      if (turn !== generation) return;
      if (!Array.isArray(items)) throw new Error('requestFailed');
      records = items.flatMap(record => record.kind === 'home' ? [record,{...record,layout:'journal'}] : [record]);
      index = versions;
      const previous = selected;
      const firstRecord = row() ?? order()[0];
      selected = firstRecord ? selectionKey(firstRecord) : '';
      const first = !history || previous !== selected;
      if (first) { history = null; documents = {}; }
      listing = false;
      if (selected) await getHistory(first);
    } catch (error) {
      if (turn === generation) { failed = true; handleError(error); }
    } finally {
      if (turn === generation) { listing = false; render(); watch(turn); }
    }
  }

  async function selectPage(key) {
    if (writing || listing) return;
    if (selected !== key || !history || failed) {
      selected = key; documents = {}; history = null;
      await getHistory(true);
    }
    if (document.activeElement?.name === 'item-' + key) root.querySelector('#edition-history-heading')?.focus();
  }

  function rowActions(record) {
    const state = stateFor(record);
    if (record.archived) {
      if (record.kind !== 'page') return [];
      const actions = ['restore','delete'];
      if (state.publication === 'pendingRemoval') actions.push('retry');
      return actions;
    }
    const published = publishedLayout(record.published,record.layout || record.kind);
    const actions = state.draft ? ['preview','publish'] : [];
    if (state.draft && published) actions.push('discard');
    if (['pending','pendingRemoval'].includes(state.publication)) actions.push('retry');
    if (published) actions.push('unpublish');
    if (record.kind === 'page') actions.push('archive');
    return actions;
  }

  async function reviewPage(record, action) {
    const turn = generation;
    // Keep the revision and draft the editor chose while checking incoming links.
    const page = {...record};
    let impact;
    writing = true; render();
    try { impact = await withdrawalImpact(page); }
    catch (error) { if (turn === generation) handleError(error); }
    finally { if (turn === generation) { writing = false; render(); } }
    if (turn !== generation || !impact) return;
    root.querySelector('[name="' + CSS.escape(action + '-' + selectionKey(page)) + '"]')?.focus({preventScroll:true});
    withdrawalDialog = reviewWithdrawal({root,page,...impact,t,title,action,confirm:replacement => {
      if (turn === generation) void act(page,action,replacement);
    }});
  }

  async function changeTrash(record, action, replacement) {
    const removing = action === 'delete';
    const confirmation = {delete:'confirmDeleteArchivedPage',archive:record.published ? null : 'confirmArchiveSavedDraft'}[action];
    if (confirmation && !window.confirm(t(confirmation,{name:title(record)}))) return;
    const turn = generation;
    selected = selectionKey(record); documents = {}; history = null;
    writing = true; feedback('saving'); render();
    try {
      if (removing) {
        const deleted = await rpc('admin_delete_archived_page',{page_key:record.item_key,expected_revision:record.revision});
        if (turn !== generation) return;
        if (deleted !== true) throw new Error('requestFailed');
        records = records.filter(item => item !== record);
        try { recoveryStore(window.sessionStorage,draftStorageScope()).remove(record); } catch { /* Storage can be disabled. */ }
      } else {
        const saved = await writeEdition(record,'page',{item_key:record.item_key,expected_revision:record.revision,
          document:record.published ? record.draft : null},action,replacement);
        if (turn !== generation) return;
        if (!saved?.revision || saved.archived !== (action === 'archive') || saved.published !== null) throw new Error('requestFailed');
        Object.assign(record,saved);
      }
      feedback({delete:'deletedArchivedPage',restore:'restoredPage',archive:replacement === undefined ? 'archivedSavedDraft' : 'archivedPage'}[action]);
    } catch (error) {
      if (turn !== generation) return;
      if (error.status === 409 || error.code === 'PT409') feedback('trashPageChanged','error');
      else if (error.code === '22023') feedback({delete:'deletePageHasChildren',restore:'restorePageInvalid',
        archive:record.published ? 'publishedPageArchiveInvalid' : 'archivePageHasChildren'}[action],'error');
      else handleError(error);
    } finally {
      if (turn === generation) {
        writing = false;
        await load();
        if (generation === turn + 1 && document.activeElement === document.body) {
          (root.querySelector('[aria-current="true"]') || root.querySelector('h1'))?.focus({preventScroll:true});
        }
      }
    }
  }

  function preview(record, blockId, trigger, contentLang = language()) {
    try {
      previewDialog = openDraftPreview({root,record,records,t,language,handleError,title:title(record),
        blockId,contentLang,trigger});
    } catch (error) { handleError(error,blockId ? 'blockPreviewUnavailable' : 'draftPreviewUnavailable'); }
  }

  async function act(record, action, replacement) {
    if (writing || listing || pending || !rowActions(record).includes(action)) return;
    if (action === 'preview') return preview(record);
    if (record.kind === 'page' && record.published && ['unpublish','archive'].includes(action) && replacement === undefined) {
      return reviewPage(record,action);
    }
    if (['restore','delete','archive'].includes(action)) return changeTrash(record,action,replacement);
    if (action === 'unpublish' && record.kind !== 'page' && !window.confirm(t('confirmWithdrawItem',{name:title(record)}))) return;
    if (action === 'discard' && !window.confirm(t('confirmDiscardSavedDraft',{name:title(record)}))) return;
    const turn = generation;
    const messages = editionMessages[action] || editionMessages.publish;
    writing = true;
    selected = selectionKey(record); documents = {}; history = null;
    feedback('saving'); render();
    try {
      if (action !== 'retry') {
        const layout = record.layout || record.kind;
        let saved;
        if (action === 'publish') saved = await publishSavedEdition(record);
        else if (action === 'unpublish') saved = await writeEdition(record,layout,{item_key:record.item_key,
          expected_revision:record.revision, document:record.draft},action,replacement);
        else saved = await rpc('admin_discard_cms_draft',{item_kind:record.kind,item_key:record.item_key,
          expected_revision:record.revision,layout_kind:layout});
        if (turn !== generation) return;
        if (!saved?.revision || !saved.draft || (action === 'unpublish' && (saved.archived || publishedLayout(saved.published,layout)))) {
          throw new Error('requestFailed');
        }
        for (const related of records.filter(item => versionKey(item) === versionKey(record))) Object.assign(related,saved);
        feedback(action !== 'discard' && index?.maintenance ? 'cmsSavedDuringMaintenance' : messages.saved);
      } else {
        await rpc('admin_retry_cms_release');
        if (turn !== generation) return;
        feedback('cmsDeliveryRequested');
      }
    } catch (error) {
      if (turn !== generation) return;
      if (error.publicationIssue) feedback(error.publicationIssue,'error');
      else if (error.status === 409 || error.code === 'PT409') feedback(messages.conflict,'error');
      else if (error.code === '22023') feedback(messages.invalid,'error');
      else handleError(error,messages.failure);
    } finally {
      if (turn === generation && action === 'unpublish') {
        writing = false;
        await load();
      } else if (turn === generation) {
        if (action === 'publish' || action === 'retry') void delivery?.refresh?.();
        await getHistory(true);
        if (turn === generation) { writing = false; render(); }
      }
    }
  }

  function labelVersion(v, state) {
    const latest = history.versions[0] === v;
    const hidden = hiddenEdition(v,row().layout || row().kind);
    const status = v.version === state.live ? (hidden ? 'absent' : 'live') : latest ? state.publication : 'earlier';
    const action = hidden ? w('withdrawal') : w('edition');
    return [action + ' ' + v.version, w(status), v.baseline && w('baseline'), date(v.date)].filter(Boolean).join(' · ');
  }

  function labelledSelect(name, caption, value, options, changed) {
    const control = select(name,value,options);
    control.disabled = listing || writing;
    control.addEventListener('change', () => changed(control.value));
    const label = field(caption,control);
    label.className = 'edition-select';
    return label;
  }

  function changePair(side,id) {
    if (side === 'from') from = id;
    else to = id;
    if (/^\d+$/.test(id) && !Object.hasOwn(documents,id)) void getHistory();
    else render();
  }

  function valueView(value) {
    if (value == null || value === '') return el('span',w(value === '' ? 'empty' : 'noValue'),'meta');
    if (typeof value === 'boolean') return el('span',w(value ? 'yes' : 'no'));
    if (parseRichText(value)) {
      const rich = formattedCopy(value,'',true);
      for (const link of rich.querySelectorAll('a[href]')) link.after(el('small',' (' + link.getAttribute('href') + ')','meta'));
      return rich;
    }
    return el('span',String(value));
  }

  function fieldRow(change) {
    const display = key => /^\d+$/.test(key) ? String(Number(key) + 1) :
      fieldLabels[key] ? t(fieldLabels[key]) : fieldName(key,language());
    const path = change.path.filter(key => key !== 'en' && key !== 'it').map(display);
    const heading = el('h4',path.join(' · '));
    if (!change.path.includes(locale)) heading.append(el('small',' · ' + w('shared'),'meta'));
    const line = el('div',undefined,'edition-field');
    const pair = el('div',undefined,'edition-pair');
    for (const [label,value] of [['before',change.before],['after',change.after]]) {
      const cell = el('div');
      const content = valueView(value);
      if (change.path.includes(locale)) content.lang = locale;
      cell.append(el('small',w(label),'meta'),content);
      pair.append(cell);
    }
    line.append(heading,pair);
    return line;
  }

  function comparison() {
    const panel = el('section',undefined,'edition-comparison');
    panel.append(el('h2',w('compare')));
    const state = stateFor(row());
    const options = [[empty,w('none')],...history.versions.map(v => [String(v.version),labelVersion(v,state)])];
    if (state.draft || from === draft || to === draft) options.push([draft,w('draft')]);
    const choices = el('div',undefined,'edition-selects');
    choices.append(labelledSelect('from',w('before'),from,options,id => changePair('from',id)),
      labelledSelect('to',w('after'),to,options,id => changePair('to',id)),
      labelledSelect('contentLanguage',w('language'),locale,[['en',t('english')],['it',t('italian')]],id => { locale = id; render(); }));
    panel.append(choices);
    if (pending || failed) return panel;
    const layout = row().layout || row().kind;
    const source = id => id === draft ? history.draft : id === empty ? null : documents[id];
    const left = normaliseTemplate(source(from),layout), right = normaliseTemplate(source(to),layout);
    const diff = compareDocuments(left,right,locale);
    const changes = el('div',undefined,'edition-changes');
    changes.lang = language();
    if (!diff.fields.length && !diff.blocks.length) {
      const message = el('p',w('noChanges'),'meta'); message.lang = language(); changes.append(message);
    }
    for (const change of diff.fields) changes.append(fieldRow(change));
    for (const block of diff.blocks) {
      const card = el('div',undefined,'record');
      const sectionName = id => templateSections[layout]?.find(section => section.id === id)?.[language()];
      const label = sectionName(block.id) || t(types[block.type] ?? 'pageBlockType');
      const heading = el('h3',(block.group === 'journalBlocks' ? 'Journal · ' : '') + label);
      const actions = ['added','removed','moved','modified'].filter(key => block[key]).map(w);
      function position(doc, parent, index) {
        if (!index) return null;
        const path = [];
        const visited = new Set();
        while (parent && !visited.has(parent)) {
          visited.add(parent);
          const node = doc?.[block.group]?.find(item => item.id === parent);
          if (!node) break;
          const copy = node[locale] || {};
          path.unshift(sectionName(node.id) || plainText(copy.label || copy.body || copy.alt || '').slice(0,40) || node.id);
          parent = node.parentId;
        }
        return [w('page'),...path,index].join(' › ');
      }
      const positions = [position(left,block.beforeParent,block.before),position(right,block.afterParent,block.after)].filter(Boolean);
      const detail = actions.join(' · ') + ' · ' + w('position') + ' ' + (block.moved ? positions.join(' → ') : positions.at(-1));
      const previews = el('div',undefined,'actions');
      for (const [side,edition,doc] of [['before',from,left],['after',to,right]]) {
        const entry = doc?.[block.group]?.find(item => item.id === block.id);
        if (!entry) continue;
        const record = {...row(),draft:source(edition)};
        const {label} = blockIdentity(entry,layout,record.draft,locale,t);
        const control = blockPreviewButton(entry.id,selectionKey(record)+'#'+side,label,t,
          (id,trigger) => preview(record,id,trigger,locale),w(side));
        control.disabled = writing || listing;
        previews.append(control);
      }
      card.append(heading,el('p',detail,'meta'),previews,...block.fields.map(fieldRow));
      changes.append(card);
    }
    panel.append(changes);
    return panel;
  }

  function itemList() {
    const section = el('section');
    const heading = el('h2',w('items')); heading.id = 'edition-items-heading';
    const list = el('ul',undefined,'edition-items');
    list.setAttribute('aria-labelledby',heading.id);
    const titles = new Map();
    for (const record of records) titles.set(title(record),(titles.get(title(record)) ?? 0) + 1);
    for (const record of order()) {
      const key = selectionKey(record);
      const label = title(record);
      const name = titles.get(label) > 1 ? label + ' · ' + record.item_key : label;
      const state = stateFor(record);
      const item = el('li');
      item.dataset.key = key;
      const selectItem = button(name,() => void selectPage(key),'edition-item-title');
      selectItem.name = 'item-' + key;
      selectItem.dataset.action = 'select';
      if (key === selected) selectItem.setAttribute('aria-current','true');
      if (writing || listing) selectItem.setAttribute('aria-disabled','true');
      selectItem.setAttribute('aria-controls','edition-detail');
      const identity = el('div',undefined,'edition-item-identity');
      const typeName = record.kind === 'offer' ? t('offer') : w(record.kind === 'article' ? 'article' : 'page');
      const type = el('span',typeName,'meta edition-item-type');
      type.id = 'edition-type-' + key;
      selectItem.setAttribute('aria-describedby',type.id);
      identity.append(selectItem,type);
      const status = [w(state.publication)];
      if (record.archived) status.push(w('archived'));
      else if (state.draft) status.push(w('draft'));
      item.append(identity,el('span',status.join(' · '),'meta edition-item-status'));
      const actions = el('div',undefined,'edition-item-actions');
      for (const action of rowActions(record)) {
        const translation = {restore:'restorePage',archive:'archivePage'}[action];
        const label = translation ? t(translation) : w(action);
        const control = button(label,() => void act(record,action));
        control.name = action + '-' + key;
        control.dataset.action = action;
        control.setAttribute('aria-label',label + ' · ' + name);
        control.setAttribute('aria-describedby',type.id);
        control.disabled = writing || listing || pending || (failed && key === selected);
        const icon = {delete:'trash',archive:'trash',discard:'undo',retry:'refresh',unpublish:'withdraw'}[action] || action;
        actions.append(withActionIcon(control,icon));
      }
      if (actions.childElementCount) item.append(actions);
      const outline = versionBlocks(record.draft,record.layout || record.kind,{
        lang:language(),t,owner:key,expanded:expandedBlocks.has(key),disabled:writing || listing || pending,
        onPreview:(blockId,trigger) => preview(record,blockId,trigger),
        onToggle(open) {
          if (open) expandedBlocks.add(key);
          else expandedBlocks.delete(key);
        }
      });
      if (outline) {
        const summary = outline.querySelector('summary');
        summary.setAttribute('aria-label',summary.textContent + ' · ' + name);
        item.append(outline);
      }
      list.append(item);
    }
    section.append(heading,list);
    return section;
  }

  function render() {
    if (withdrawalDialog?.open) return;
    const active = root.contains(document.activeElement) ? document.activeElement : null;
    const focus = active?.name, focusRow = active?.closest('.edition-items > li')?.dataset.key;
    if (head.parentNode !== root) root.replaceChildren(head,contents);
    const maintenance = index?.maintenance === true;
    if (delivery?.parentNode !== root || delivery.lang !== language() || delivery.hasAttribute('data-maintenance') !== maintenance) {
      delivery?.remove();
      delivery = releaseStatus(language(), {schedule:true, maintenance});
      root.insertBefore(delivery,contents);
    }
    const heading = el('h1',t('cmsVersions')); heading.tabIndex = -1;
    const actions = el('div',undefined,'actions');
    const back = el('a',t('returnContent'),'secondary brand-button brand-button--secondary'); back.href = '#cms';
    const refresh = button(t('refresh'),() => void load());
    refresh.name = 'refresh';
    refresh.disabled = pending || writing || listing;
    actions.append(withActionIcon(back,'back'),withActionIcon(refresh,'refresh'));
    head.replaceChildren(heading,actions);
    contents.replaceChildren();
    if (records.length) contents.append(itemList());
    const detail = el('div'); detail.id = 'edition-detail'; contents.append(detail);
    if (history) {
      const state = stateFor(row());
      const list = el('ul',undefined,'edition-history');
      if (state.draft) list.append(el('li',[w('draft'),date(history.draft_saved_at)].filter(Boolean).join(' · ')));
      for (const edition of history.versions) list.append(el('li',labelVersion(edition,state)));
      const overview = el('section',undefined,'edition-overview');
      const historyHeading = el('h2',w('history') + ' · ' + title(row()));
      historyHeading.id = 'edition-history-heading'; historyHeading.tabIndex = -1;
      overview.append(historyHeading,el('p',w(state.publication),'meta'),list);
      if (!history.versions.length) overview.append(el('p',w('noHistory'),'meta'));
      detail.append(overview,comparison());
    }
    if (listing || pending || failed) {
      const status = el('p',listing || pending ? t('loading') : w('comparisonError'),'meta');
      status.setAttribute('role','status'); detail.append(status);
    }
    if (focus) {
      const previous = root.querySelector('[name="' + CSS.escape(focus) + '"]:not(:disabled)');
      const fallback = focusRow && root.querySelector('[name="' + CSS.escape('item-' + focusRow) + '"]');
      (previous || fallback || null)?.focus({preventScroll:true});
    } else if (focusRow && active.matches('.edition-blocks > summary')) {
      root.querySelector('[data-key="' + CSS.escape(focusRow) + '"] .edition-blocks > summary')?.focus({preventScroll:true});
    } else if (active?.id === 'edition-history-heading') root.querySelector('#edition-history-heading')?.focus({preventScroll:true});
  }
  return { load, render, reset };
}
