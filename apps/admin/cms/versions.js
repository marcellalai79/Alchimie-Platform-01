import { element as el, button, field, select } from '../dom.js';
import { withActionIcon } from '../action-icon.js';
import { rpc, publicMedia } from '../api.js';
import { formattedCopy } from '../rich-editor.js';
import { parseRichText } from '../rich-text.mjs';
import { templateSections, templateBlocks } from '../template-sections.mjs';
import { fieldName } from './cms-fields.js';
import { canonicalJson } from './book-revision.mjs';
import { compareDocuments, editionState, readVersionIndex, versionKey } from './version-diff.mjs';

const words = {
  page: ['Page or story','Pagina o articolo'], draft: ['Saved draft','Bozza salvata'], live: ['Visible on the website','Visibile sul sito'],
  absent: ['Absent from the website','Assente dal sito'], pending: ['Awaiting publication','In attesa di pubblicazione'],
  pendingRemoval: ['Awaiting removal','In attesa di ritiro'], unknown: ['Website edition unavailable','Edizione del sito non disponibile'],
  edition: ['Edition','Edizione'], withdrawal: ['Withdrawal','Ritiro'], baseline: ['Start of history','Inizio dello storico'],
  history: ['Publication history','Storico delle pubblicazioni'], compare: ['Compare changes','Confronta le modifiche'],
  before: ['Before','Prima'], after: ['After','Dopo'], none: ['No published content','Nessun contenuto pubblicato'],
  noChanges: ['No changes in this language or in shared settings.','Nessuna modifica in questa lingua o nelle impostazioni condivise.'],
  shared: ['Shared','Condiviso'], empty: ['Empty','Vuoto'], added: ['Added','Aggiunto'], removed: ['Removed','Rimosso'],
  moved: ['Moved','Spostato'], modified: ['Edited','Modificato'], position: ['Position','Posizione'],
  earlier: ['Earlier publication','Pubblicazione precedente'], archived: ['In trash','Nel cestino'],
  noHistory: ['No editions have been published yet.','Nessuna edizione è stata ancora pubblicata.'],
  language: ['Content language','Lingua del contenuto'], comparisonError: ['Could not load the editions.','Impossibile caricare le edizioni.'],
  yes: ['Yes','Sì'], no: ['No','No'], noValue: ['—','—']
};
const types = { text:'pageText', image:'pageImage', 'image-text':'pageImageText', quote:'pageQuote', button:'pageButton' };
const fieldLabels = { alt:'pageAlt', caption:'pageCaption', attribution:'pageAttribution', href:'pageLinkUrl',
  fit:'pageFit', size:'pageSize', slug:'pageSlug', showInMenu:'pageShowInMenu' };
const empty = 'empty', draft = 'draft';
const releaseUrl = new URL('/media-release.json', publicMedia);

async function fetchIndex() {
  try {
    const response = await fetch(releaseUrl, { credentials:'omit', cache:'no-store', redirect:'error',
      referrerPolicy:'no-referrer', signal:AbortSignal.timeout(15000) });
    return response.ok ? readVersionIndex(await response.json()) : null;
  } catch { return null; }
}

function normaliseTemplate(doc, kind) {
  if (!doc || !templateSections[kind]) return doc;
  const result = {...doc, blocks:templateBlocks(doc,kind)};
  if (kind === 'home') result.journalBlocks = templateBlocks(doc,'journal');
  return result;
}

export function createVersionView(root, { t, language, handleError }) {
  let records = [], index = null, selected = '', history, documents = {};
  const summaries = new WeakMap();
  let from = empty, to = draft, locale = 'en', pending = false, failed = false;
  let generation = 0, request = 0, timer;
  const w = key => words[key][language() === 'it' ? 1 : 0];
  const row = () => records.find(record => versionKey(record) === selected);
  const title = record => record.draft[language()]?.title || record.draft.en?.title ||
    (record.kind === 'page' ? record.item_key : t(record.kind));
  const date = value => value ? new Intl.DateTimeFormat(language(), {dateStyle:'medium',timeStyle:'short'}).format(new Date(value)) : '';

  function reset() {
    generation++; request++; clearTimeout(timer);
    records = []; history = null; documents = {}; selected = ''; index = null; pending = failed = false;
    locale = language(); from = empty; to = draft;
  }

  function stateFor(record) {
    const cached = summaries.get(record);
    if (cached?.index === index && cached.draft === record.draft && cached.published === record.published &&
        cached.version === record.publication_version) return cached.state;
    const state = editionState(record,index);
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
      Object.assign(record,{draft:data.draft, published:data.published, archived:data.archived, publication_version:latest?.version ?? 0});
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
      if (!document.hidden) {
        const next = await fetchIndex();
        if (turn !== generation) return;
        if (canonicalJson(index) !== canonicalJson(next)) {
          index = next;
          const live = row() && index?.[selected];
          if (live && history && !history.versions.some(item => item.version === live)) await getHistory();
          else render();
        }
      }
      if (turn === generation) watch(turn);
    }, 30000);
  }

  async function load() {
    const turn = ++generation;
    request++; clearTimeout(timer);
    pending = true; failed = false; render();
    try {
      const [items, versions] = await Promise.all([rpc('admin_list_cms_items'),fetchIndex()]);
      if (turn !== generation) return;
      if (!Array.isArray(items)) throw new Error('requestFailed');
      records = items; index = versions;
      const previous = selected;
      const firstRecord = row() ?? order()[0];
      selected = firstRecord ? versionKey(firstRecord) : '';
      const first = !history || previous !== selected;
      if (first) { history = null; documents = {}; }
      if (selected) await getHistory(first);
    } catch (error) {
      if (turn === generation) { failed = true; handleError(error); }
    } finally {
      if (turn === generation) { pending = false; render(); watch(turn); }
    }
  }

  function selectPage(key) {
    selected = key; documents = {}; history = null;
    void getHistory(true);
  }

  function labelVersion(v, state) {
    const latest = history.versions[0] === v;
    const status = v.version === state.live ? 'live' : latest ? state.publication : 'earlier';
    const action = v.withdrawn ? w('withdrawal') : w('edition');
    return [action + ' ' + v.version, w(status), v.baseline && w('baseline'), date(v.date)].filter(Boolean).join(' · ');
  }

  function labelledSelect(name, caption, value, options, changed) {
    const control = select(name,value,options);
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
    const read = id => normaliseTemplate(id === draft ? history.draft : id === empty ? null : documents[id],row().kind);
    const diff = compareDocuments(read(from),read(to),locale);
    const changes = el('div',undefined,'edition-changes');
    changes.lang = language();
    if (!diff.fields.length && !diff.blocks.length) {
      const message = el('p',w('noChanges'),'meta'); message.lang = language(); changes.append(message);
    }
    for (const change of diff.fields) changes.append(fieldRow(change));
    for (const block of diff.blocks) {
      const card = el('div',undefined,'record');
      const sectionKind = block.group === 'journalBlocks' ? 'journal' : row().kind;
      const label = templateSections[sectionKind]?.find(section => section.id === block.id)?.[language()] || t(types[block.type] ?? 'pageBlockType');
      const heading = el('h3',(block.group === 'journalBlocks' ? 'Journal · ' : '') + label);
      const actions = ['added','removed','moved','modified'].filter(key => block[key]).map(w);
      const positions = [block.before,block.after].filter(Number.isInteger);
      const detail = actions.join(' · ') + ' · ' + w('position') + ' ' + (block.moved ? positions.join(' → ') : positions.at(-1));
      card.append(heading,el('p',detail,'meta'),...block.fields.map(fieldRow));
      changes.append(card);
    }
    panel.append(changes);
    return panel;
  }

  function render() {
    const focus = root.contains(document.activeElement) ? document.activeElement?.name : '';
    root.replaceChildren();
    const head = el('div',undefined,'section-head');
    const heading = el('h1',t('cmsVersions')); heading.tabIndex = -1;
    const actions = el('div',undefined,'actions');
    const back = el('a',t('returnContent'),'secondary brand-button brand-button--secondary'); back.href = '#cms';
    const refresh = button(t('refresh'),() => void load());
    refresh.disabled = pending;
    actions.append(withActionIcon(back,'back'),withActionIcon(refresh,'refresh'));
    head.append(heading,actions); root.append(head);
    if (records.length) {
      const titles = new Map();
      for (const record of records) titles.set(title(record),(titles.get(title(record)) ?? 0) + 1);
      const options = order().map(record => {
        const state = stateFor(record);
        const label = title(record);
        const labels = titles.get(label) > 1 ? [label,record.item_key,w(state.publication)] : [label,w(state.publication)];
        if (record.archived) labels.push(w('archived'));
        else if (state.draft) labels.push(w('draft'));
        return [versionKey(record),labels.join(' · ')];
      });
      root.append(labelledSelect('item',w('page'),selected,options,selectPage));
    }
    if (history) {
      const state = stateFor(row());
      const list = el('ul',undefined,'edition-history');
      if (state.draft) list.append(el('li',[w('draft'),date(history.draft_saved_at)].filter(Boolean).join(' · ')));
      for (const edition of history.versions) list.append(el('li',labelVersion(edition,state)));
      const overview = el('section',undefined,'edition-overview');
      overview.append(el('h2',w('history')),el('p',w(state.publication),'meta'),list);
      if (!history.versions.length) overview.append(el('p',w('noHistory'),'meta'));
      root.append(overview,comparison());
    }
    if (pending || failed) {
      const status = el('p',pending ? t('loading') : w('comparisonError'),'meta');
      status.setAttribute('role','status'); root.append(status);
    }
    if (focus) root.querySelector('[name="' + CSS.escape(focus) + '"]')?.focus({preventScroll:true});
  }
  return { load, render, reset };
}
