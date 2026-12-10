import { button, element as el, field } from '../dom.js';
import { withActionIcon } from '../action-icon.js';
import { canonicalJson } from './book-revision.mjs';
import { draftStorageScope, rpc, uploadPhoto } from '../api.js';
import { createMediaChooser } from '../media-library.js';
import { releaseStatus } from './site-release.js';
import { draftWriter, recoveryStore } from './page-drafts.mjs';
import { reviewWithdrawal, withdrawalImpact } from './page-withdrawal.js';
import { fieldName, makeDocument, newRow, slug, withDocumentDefaults } from './cms-fields.js';
import { richField } from '../rich-editor.js';
import { plainText } from '../rich-text.mjs';
import { editablePhotoFields, narratives, prepareDocument, preparePublication, writeEdition } from './edition-publication.js';
import { publishedLayout } from './block-state.mjs';
import { contentTreeList, contentPlacement } from './content-tree.js';
import { cmsTree, contentId } from '../cms-tree.mjs';
import { homeFeaturedLabel, templateSections, templateBlocks, templateBlockKey } from '../template-sections.mjs';
import { offerPreview, publishedRecords, templatePreview } from './template-preview.js';
import { openDraftPreview } from './draft-preview.js';
import { createBookPreview } from './book-preview.js';
import { makePage, blockIssue, createPageEditor, pageEditorSection } from './pages.js';
import { createBookPublicationStatus } from './publication-status.js';

const locales = ['en', 'it'];
const pattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const retiredFields = {
  home: new Set(['tagline']),
  book: new Set(['languages', 'home', 'offers']),
  offers: new Set(['heroLeft', 'heroTagline', 'established', 'navCta', 'platformHome']),
  offer: new Set(['no']),
};
const pageDetailFields = {
  home:['pageTitle','metaDescription'], offers:['pageTitle','metaDescription'], book:['title','metaDescription'],
  journal:['journalTitle','journalDescription'], article:['title','description','path'], offer:['title']
};
const sectionPaths = {home:'/', offers:'/offers/', book:'/book/', journal:'/journal/'};
const homeFooterFields = new Set(['footerLine','footerCopy','explore','letterLabel','letterBody','letterCta','letterDone']);
const homeSharedFormFields = new Set(['fieldEmail','emailErr','deliveryErr','sending']);
const multiline = new Set(['lede', 'desc', 'homeDesc', 'description', 'opening', 'body', 'closing', 'intro', 'author', 'heroDek', 'founderBody', 'consultSummary', 'letterBody', 'dek', 'quote', 'closeDek', 'offeringsDek']);

function actionButton(icon, text, onClick, className) {
  return withActionIcon(button(text, onClick, className), icon);
}

function listItemKey(row, kind) {
  return kind === 'journal' ? 'journal-index' : row.item_key;
}

function group(legend, className = 'copy-group') {
  const node = el('fieldset', undefined, className);
  node.append(el('legend', legend));
  return node;
}

export function createCms(root, { t, language, feedback, handleError, lock }) {
  let records = [];
  const expanded = new Set(['offers','journal']);
  const treeFilters = {query:'',type:''};
  let editing = null;
  let contentLang = 'en';
  let dirty = false;
  let preview = false;
  let pending = false;
  let loading = false;
  let loaded = false;
  let loadId = 0;
  const uploads = new Map();
  const publication = createBookPublicationStatus();
  let bookPreview, blockDialog, pageEditor, layoutKind;
  const layouts = new Map();
  function clearLayouts() {
    for (const editor of layouts.values()) editor.dispose();
    layouts.clear();
  }
  let trash = false;
  let device = 'iphone';
  let lastFocus = null;
  let lastBlockFocus = null;
  let writer, store, draftState = '';
  const name = key => fieldName(key, language());
  const canLeave = () => !dirty || window.confirm(t(writer?.recoverable ? 'confirmLeaveDraft' : 'confirmDiscard'));

  function reset() {
    blockDialog?.close();
    blockDialog = null;
    writer?.dispose(); writer = store = null; draftState = '';
    records = [];
    clearLayouts(); pageEditor?.dispose(); pageEditor = null;
    trash = false;
    editing = null;
    preview = dirty = loading = loaded = pending = false;
    clearUploads();
    bookPreview = null;
    publication.stop();
    lastFocus = null;
    lastBlockFocus = null;
    treeFilters.query = treeFilters.type = '';
    loadId++;
    root.replaceChildren();
  }

  async function load(isCurrent = () => true) {
    const requestId = ++loadId;
    const current = () => requestId === loadId && isCurrent();
    loading = true;
    loaded = false;
    render();
    try {
      const result = await rpc('admin_list_cms_items');
      if (!current()) return;
      if (!Array.isArray(result)) throw new Error('requestFailed');
      records = result;
      let storage;
      try { storage = window.sessionStorage; } catch {}
      store = recoveryStore(storage, draftStorageScope());
      loaded = true;
    } catch (error) {
      if (current()) handleError(error);
    } finally {
      if (current()) {
        loading = false;
        render();
      }
    }
  }

  function title(row) {
    if (row.kind === 'page') return row.draft[language()]?.title || row.draft.en?.title || row.draft.it?.title || t('unnamedPage');
    if (!['offer', 'article'].includes(row.kind)) return t(row.kind);
    return row.draft[language()]?.title || row.draft.en?.title || row.item_key || t(row.kind === 'offer' ? 'newOffer' : 'newArticle');
  }

  function showBlockPreview(row, layout, blockId, trigger, published = false) {
    const liveDraft = row === editing && !published;
    try {
      const dialog = openDraftPreview({
        root, record:{...row, layout, draft:published ? row.published : row.draft}, records, t, language, handleError,
        title:layout === 'journal' ? t('journal') : title(row), blockId, trigger,
        contentLang:row === editing ? contentLang : language(),
        sourceEditor:liveDraft ? pageEditor || layouts.get(layout) : undefined,
        localImageUrl:liveDraft ? field => uploads.get(field)?.url : undefined
      });
      blockDialog = dialog;
      dialog.addEventListener('close', () => { if (blockDialog === dialog) blockDialog = null; }, {once:true});
    } catch (error) { handleError(error, 'blockPreviewUnavailable'); }
  }

  function previewEditorBlock({id, layout, published, trigger}) {
    showBlockPreview(editing, layout, id, trigger, published);
  }

  function open(row, kind = row.kind, selectedLanguage = language()) {
    writer?.dispose(); writer = null; draftState = '';
    clearLayouts(); pageEditor?.dispose();
    layoutKind = kind;
    editing = structuredClone(row);
    pageEditor = row.kind === 'page' ? createPageEditor({ row:() => editing, t, language, contentLanguage:() => contentLang, markDirty, save, saveBlock, previewBlock:previewEditorBlock, handleError }) : null;
    editing.draft = withDocumentDefaults(row.kind,editing.draft);
    for (const type of (row.kind === 'home' ? ['home','journal'] : [row.kind])) {
      if (!templateSections[type]) continue;
      layouts.set(type, createPageEditor({ row:() => editing, t, language, contentLanguage:() => contentLang, markDirty,
        save, saveBlock, previewBlock:previewEditorBlock, handleError, templateKind:type, nativeFields, nativeSummary:type === 'offers' ? offerBlockSummary : undefined,
        onStructure:() => bookPreview?.update('blocks'), onUploads:updateUploadControls }));
    }
    contentLang = selectedLanguage;
    preview = dirty = false;
    if (store && !row.archived && (row.revision || row.kind === 'page')) {
      makeWriter();
      const local = store.entries().find(entry => entry.kind === row.kind && entry.item_key === row.item_key);
      if (local) dirty = writer.restore(local);
    }
    clearUploads();
    device = 'iphone';
    lastFocus = contentId(row, kind);
    lastBlockFocus = null;
    feedback();
    render(true);
  }

  function create(kind) {
    if (kind === 'page') {
      open({kind, item_key:'page-' + crypto.randomUUID(), revision:0, draft:makePage(), published:null, archived:false});
      return;
    }
    const orders = records.filter(row => row.kind === kind).map(row => row.draft.order || 0);
    open({ kind, item_key: '', revision: 0, draft: makeDocument(kind, Math.max(0, ...orders) + 1), published: null });
  }

  function back() {
    if (pending || !canLeave()) return;
    writer?.dispose(); writer = null;
    clearLayouts(); pageEditor?.dispose(); pageEditor = null;
    editing = null;
    clearUploads();
    preview = dirty = false;
    feedback();
    function reveal(node) {
      if (node.id === lastFocus) return true;
      if (!node.children.some(reveal)) return false;
      expanded.add(node.id);
      return true;
    }
    if (!treeFilters.query.trim() && !treeFilters.type) cmsTree(records).some(reveal);
    render();
    const previousBlock = [...root.querySelectorAll('[data-edit-block]')].find(node =>
      node.dataset.blockOwner === lastFocus && node.dataset.editBlock === lastBlockFocus);
    const previous = [...root.querySelectorAll('[data-tree-item]')].find(node => node.dataset.treeItem === lastFocus);
    (previousBlock || previous || root.querySelector('[aria-controls=cms-content-results]') || root.querySelector('h1')).focus();
  }

  function status(row, kind) {
    if (!row.published) return t('draft');
    if (!publishedLayout(row.published,kind)) return t('layoutWithdrawn');
    // The Journal index has its own layout and copy inside the shared home document.
    const journalIndex = doc => [doc.journalOrder, templateBlocks(doc, 'journal'), ...locales.map(lang => [
      doc[lang]?.journalTitle ?? doc[lang]?.navJournal, doc[lang]?.journalDescription ?? doc[lang]?.journalMeta
    ])];
    function layout(doc) {
      if (kind === 'journal') return journalIndex(doc);
      if (kind !== 'home') return doc;
      const home = structuredClone(doc);
      for (const key of ['journalBlocks','journalOrder','journalWithdrawn','homeWithdrawn']) delete home[key];
      for (const lang of locales) {
        delete home[lang].journalTitle; delete home[lang].journalDescription;
      }
      return home;
    }
    const draft = layout(row.draft);
    const published = layout(row.published);
    return t(canonicalJson(draft) === canonicalJson(published) ? 'published' : 'changedDraft');
  }

  function contentRow(row, kind, recoverable, source = row, blockCount) {
    const item = el('article', undefined, 'record place-record');
    const copy = el('div');
    const heading = kind === 'journal' ? t('journal') : title(row);
    copy.append(el('h2', heading));
    const meta = kind === 'book' && !row.published?.withdrawn ? publication.view(row,language(),language()) :
      el('p',[t(kind === 'journal' ? 'journalIndex' : kind),status(row,kind)].join(' · '),'meta');
    if (blockCount !== undefined) {
      const unit = language() === 'it' ? (blockCount === 1 ? 'blocco' : 'blocchi') : (blockCount === 1 ? 'block' : 'blocks');
      meta.append(' · ',el('span',blockCount + ' ' + unit,'cms-tree-block-count'));
    }
    copy.append(meta);
    if (recoverable) copy.append(el('span', t('draftRecoverable'), 'hint'));
    const label = t(row.archived ? 'restorePage' : 'edit');
    const edit = actionButton(row.archived ? 'restore' : 'edit', label, () => {
      open(source, kind);
      if (row.archived) void save('restore');
    });
    if (row.archived) edit.dataset.action = 'restore';
    edit.setAttribute('aria-label', label + ' · ' + heading);
    edit.dataset.item = listItemKey(row, kind);
    edit.dataset.treeItem = contentId(row, kind);
    item.append(copy, edit);
    return item;
  }

  function list() {
    const head = el('div', undefined, 'section-head cms-list-head');
    const heading = el('h1', t('cms'));
    heading.tabIndex = -1;
    const actions = el('div', undefined, 'actions');
    const refresh = actionButton('refresh', t('refresh'), () => { feedback(); void load(() => !root.hidden && !editing); });
    refresh.disabled = loading;
    const newPage = actionButton('add-page', t('newPage'), () => create('page'), 'primary brand-button');
    newPage.dataset.newPage = '';
    const trashToggle = actionButton(trash ? 'back' : 'trash', t(trash ? 'returnContent' : 'pageTrash'), () => {
      trash = !trash; feedback(); render();
      root.querySelector('[data-action=trash]').focus();
    });
    trashToggle.dataset.action = 'trash';
    trashToggle.setAttribute('aria-pressed', String(trash));
    if (trash) heading.textContent = t('pageTrash');
    if (!trash) actions.append(newPage, actionButton('add-offer', t('newOffer'), () => create('offer')), actionButton('add-article', t('newArticle'), () => create('article')));
    const history = el('a', t('cmsVersions'), 'secondary brand-button brand-button--secondary');
    history.href = '#versions';
    actions.append(withActionIcon(history, 'history'), refresh, trashToggle);
    for (const control of actions.children) control.disabled = loading;
    head.append(heading, actions);
    const rows = el('div', undefined, 'records');
    const local = store?.entries() || [];
    const recovered = local.flatMap(row => {
      const server = records.find(entry => row.kind === entry.kind && row.item_key === entry.item_key);
      if (!server) return [{...row, revision:0, published:null}];
      // Keep locally edited pages discoverable if another editor archived the original.
      if (server.archived) return [{...server, archived:false}];
      return [];
    });
    const visible = [...records, ...recovered].filter(row => Boolean(row.archived) === trash);
    if (loading || (loaded && !visible.length)) rows.append(el('p', t(loading ? 'loading' : trash ? 'pageTrashEmpty' : 'noContent'), 'empty'));
    if (loaded && trash) {
      for (const row of visible) rows.append(contentRow(row,row.kind,false));
    } else if (loaded && visible.length) {
      const sourceRows = new Map();
      const treeRows = visible.map(row => {
        const recovery = local.find(entry => entry.kind === row.kind && entry.item_key === row.item_key);
        if (!recovery) return row;
        // Index what the editor will restore, but let its writer compare the local and server editions.
        const display = {...row, draft:recovery.draft};
        sourceRows.set(display,row);
        return display;
      });
      rows.append(contentTreeList({rows:treeRows, lang:language(), t, title, expanded,
        filters:treeFilters, previewBlock:showBlockPreview,
        contentRow:(row,kind,count) => contentRow(row,kind,sourceRows.has(row),sourceRows.get(row),count),
        openBlock(row,kind,id) {
          open(sourceRows.get(row) || row,kind);
          lastBlockFocus = id;
          // Let the new form's field-help observer finish before opening and focusing its details.
          const editor = pageEditor || layouts.get(kind);
          queueMicrotask(() => editor?.focusBlock(id));
        }
      }));
    }
    root.append(head);
    if (loaded && !trash) root.append(releaseStatus(language()));
    root.append(rows);
  }

  function markDirty() {
    if (!dirty && editing.kind === 'book') {
      root.querySelector('[data-book-publication]')?.replaceWith(publication.view(editing, language(), contentLang, true));
    }
    dirty = true;
    writer?.change();
  }

  function remember(saved) {
    const index = records.findIndex(row => row.kind === saved.kind && row.item_key === saved.item_key);
    if (index < 0) records.push(saved); else records[index] = saved;
  }

  function makeWriter() {
    const row = editing;
    writer = draftWriter({ row, store,
      async write(document, revision) {
        const saved = await rpc('admin_save_cms_item', {item_kind:row.kind, item_key:row.item_key, expected_revision:revision, document, action:'draft'});
        if (!saved?.revision || !saved.draft) throw new Error('requestFailed');
        return saved;
      },
      acknowledge(saved, clean) {
        remember(saved);
        if (clean) {
          dirty = false;
          if (saved.kind === 'book') root.querySelector('[data-book-publication]')?.replaceWith(publication.view(saved, language(), contentLang));
        }
        const archive = root.querySelector('[data-action=archive]');
        if (archive) archive.hidden = false;
      },
      report(key, error) {
        draftState = key;
        updateDraftStatus();
        if (error?.message === 'expired' || error?.status === 403) handleError(error);
      }
    });
  }

  function updateDraftStatus() {
    const area = root.querySelector('[data-draft-status]');
    if (!area) return;
    area.hidden = !draftState;
    area.querySelector('[role=status]').textContent = draftState ? t(draftState) : '';
    area.querySelector('[data-draft-retry]').hidden = !['draftRetry','draftRetryStored'].includes(draftState);
    area.querySelector('[data-draft-resolve]').hidden = draftState !== 'draftCollision';
  }

  function draftStatus() {
    const area = el('div', undefined, 'actions draft-status');
    area.dataset.draftStatus = '';
    const text = el('span', '', 'hint'); text.setAttribute('role','status');
    const retry = actionButton('refresh', t('retry'), () => void writer?.flush(), 'quiet'); retry.dataset.draftRetry = '';
    const choices = el('div', undefined, 'actions'); choices.dataset.draftResolve = '';
    choices.append(actionButton('save', t('draftKeepMine'), () => void resolveDraft(true), 'quiet'),
      actionButton('restore', t('draftUseServer'), () => void resolveDraft(false), 'quiet'));
    area.append(text, retry, choices); return area;
  }

  async function resolveDraft(keep) {
    if (pending || !writer || !window.confirm(t(keep ? 'draftConfirmMine' : 'draftConfirmServer'))) return;
    const row = editing, local = structuredClone(row.draft);
    let returnToList = false;
    withLock(true);
    try {
      const result = await rpc('admin_list_cms_items');
      if (row !== editing) return;
      const server = result.find(entry => entry.kind === row.kind && entry.item_key === row.item_key);
      if (!server && row.kind !== 'page') throw new Error('requestFailed');
      writer.clear();
      records = result;
      if (keep && row.kind === 'page' && (!server || server.archived)) {
        local.slug = '';
        open({kind:'page', item_key:'page-' + crypto.randomUUID(), revision:0, draft:local, published:null},layoutKind,contentLang);
        markDirty();
      } else if (server) {
        open(server,layoutKind,contentLang);
        if (keep && !server.archived) { editing.draft = local; markDirty(); }
      } else {
        dirty = false;
        returnToList = true;
      }
    } catch (error) { handleError(error); }
    finally { withLock(false); if (returnToList) back(); else render(); }
  }

  function setValue(object, key, value) {
    object[key] = value;
    markDirty();
    bookPreview?.update(key);
  }

  function input(object, key, labelKey = key, options = {}) {
    const value = object[key] ?? options.fallback ?? '';
    const helpKey = options.helpKey || (
      ['waitlist', 'label', 'title', 'heading'].includes(labelKey)
        ? labelKey + '-' + (options.lang ? editing.kind : 'shared')
        : labelKey
    );
    if (options.lang && narratives[editing.kind]?.includes(labelKey)) {
      const field = richField({ name:String(labelKey), label:name(labelKey), value, lang:options.lang, t,
        onInput(text) { setValue(object, key, text); } });
      field.editor.dataset.fieldHelp = helpKey;
      if (options.hint) field.root.append(el('small', t(options.hint), 'hint'));
      return field.root;
    }
    const label = el('label');
    const caption = el('span', name(labelKey));
    const textArea = multiline.has(labelKey) || (typeof value === 'string' && value.length > 100 && !options.type);
    const control = el(textArea ? 'textarea' : 'input');
    const type = options.type || (key === 'order' ? 'number' : key === 'starts_on' || key === 'ends_on' ? 'date' : typeof value === 'boolean' ? 'checkbox' : 'text');
    if (!textArea) control.type = type;
    control.name = String(labelKey);
    control.dataset.fieldHelp = helpKey;
    control.readOnly = Boolean(options.readOnly);
    if (options.lang) control.lang = options.lang;
    if (type === 'checkbox') {
      label.className = 'checkbox';
      control.checked = value;
      label.append(control, caption);
    } else {
      control.value = value;
      if (type === 'number') { control.min = '0'; control.step = '1'; }
      label.append(caption, control);
    }
    if (options.hint) label.append(el('small', t(options.hint), 'hint'));
    control.addEventListener('input', () => setValue(object, key, type === 'checkbox' ? control.checked : type === 'number' ? control.valueAsNumber || 0 : control.value));
    return label;
  }

  function arrayInput(owner, key, locale) {
    const fieldset = group(name(key), 'cms-array');
    fieldset.dataset.list = key;
    const items = owner[key];
    const add = actionButton('add', t('addRow'), () => {
      items.push(newRow(key));
      markDirty();
      draw();
      fieldset.querySelector('.cms-repeat:last-of-type input, .cms-repeat:last-of-type textarea')?.focus();
    });
    add.setAttribute('aria-label', t('addRow') + ' · ' + name(key));
    function draw() {
      fieldset.replaceChildren(el('legend', name(key)));
      items.forEach((value, i) => {
        const row = group(name(key) + ' · ' + (i + 1), 'cms-repeat');
        if (key === 'editions') {
          for (const field of ['id', 'label', 'starts_on', 'ends_on']) row.append(input(value, field));
        } else if (Array.isArray(value)) {
          const keys = key === 'sections' ? ['heading', 'body'] : ['factLabel', 'factValue'];
          keys.forEach((field, j) => row.append(input(value, j, field, { lang: locale })));
        } else {
          row.append(input(items, i, 'option', { lang: locale, helpKey: key + '-option' }));
        }
        const remove = actionButton('trash', t('removeRow'), () => {
          items.splice(i, 1);
          markDirty();
          draw();
          add.focus();
        }, 'quiet');
        remove.setAttribute('aria-label', t('removeRow') + ' · ' + name(key) + ' ' + (i + 1));
        row.append(remove);
        fieldset.append(row);
      });
      fieldset.append(add);
    }
    draw();
    return fieldset;
  }

  function discardUpload(key) {
    const job = uploads.get(key);
    if (job?.url) URL.revokeObjectURL(job.url);
    uploads.delete(key);
  }

  function clearUploads() {
    for (const key of uploads.keys()) discardUpload(key);
  }

  function uploadIssue() {
    return pageEditor?.uploadIssue() || [...layouts.values()].map(editor => editor.uploadIssue()).find(Boolean) ||
      [...uploads.values()].find(job => job.state !== 'uploadedPhoto')?.state;
  }

  function updateUploadControls() {
    const disabled = pending || Boolean(uploadIssue());
    for (const control of root.querySelectorAll('.editor-actions button, [data-edit-listed-offer]')) control.disabled = disabled;
    for (const wrapper of root.querySelectorAll('[data-upload]')) {
      const state = uploads.get(wrapper.dataset.upload)?.state;
      wrapper.querySelector('[role=status]').textContent = state === 'uploadedPhoto' ? name('cmsPhotoReady') : state ? t(state) : '';
      wrapper.querySelector('progress').hidden = state !== 'uploadingPhoto';
      wrapper.querySelector('[data-retry]').hidden = state !== 'photoUploadFailed';
      wrapper.querySelector('[data-discard]').hidden = !state || state === 'uploadedPhoto';
    }
  }

  async function sendPhoto(job) {
    job.state = 'uploadingPhoto';
    updateUploadControls();
    try {
      const address = await uploadPhoto(job.file, job.id, job.retried);
      if (uploads.get(job.key) !== job) return;
      job.state = 'uploadedPhoto';
      setValue(editing.draft, job.key, new URL(address).pathname);
      const pathField = root.querySelector('[name="' + job.key + '"]');
      if (pathField) pathField.value = editing.draft[job.key];
    } catch (error) {
      if (uploads.get(job.key) !== job) return;
      if (error.status === 401 || error.status === 403 || error.message === 'expired') handleError(error);
      job.retried = true;
      job.state = ['photoSize', 'photoType'].includes(error.message) ? error.message : 'photoUploadFailed';
    } finally {
      if (uploads.get(job.key) === job) updateUploadControls();
    }
  }

  function photo(key) {
    const wrapper = el('div', undefined, 'photo-upload');
    wrapper.dataset.upload = key;
    const field = input(editing.draft, key, key, { type: 'text', hint: 'imageHint' });
    field.querySelector('input').addEventListener('input', () => {
      discardUpload(key);
      file.value = '';
      bookPreview?.update(key);
      updateUploadControls();
    });
    const label = el('label', t('uploadPhoto') + ' · ' + name(key));
    const file = el('input');
    file.type = 'file';
    file.dataset.fieldHelp = 'photo-upload';
    file.accept = 'image/jpeg,image/png,image/webp';
    file.addEventListener('change', () => {
      if (!file.files[0]) return;
      discardUpload(key);
      const selected = file.files[0];
      const job = { key, file: selected, id: crypto.randomUUID(), retried: false };
      if (layouts.has(layoutKind) && selected.size <= 5 * 1024 * 1024) job.url = URL.createObjectURL(selected);
      uploads.set(key, job);
      markDirty();
      bookPreview?.update(key);
      void sendPhoto(job);
    });
    label.append(file, el('small', t('photoHint'), 'hint'));
    const status = el('div', undefined, 'hint');
    status.setAttribute('role', 'status');
    const progress = el('progress');
    progress.setAttribute('aria-label', t('uploadingPhoto'));
    const retry = actionButton('refresh', t('retry'), () => { const job = uploads.get(key); if (job?.state === 'photoUploadFailed') void sendPhoto(job); });
    retry.dataset.retry = '';
    const discard = actionButton('close', name('discardUpload'), () => {
      discardUpload(key);
      file.value = '';
      bookPreview?.update(key);
      updateUploadControls();
      file.focus();
    }, 'quiet');
    discard.dataset.discard = '';
    const chooser = createMediaChooser({ t, language:() => contentLang, type:'image', editorialOnly:true, choose(item) {
      const address = field.querySelector('input');
      address.value = new URL(item.url).pathname;
      address.dispatchEvent(new Event('input', { bubbles:true }));
    }});
    wrapper.append(field, label, progress, status, retry, discard, chooser);
    return wrapper;
  }

  function showBookPreview() {
    bookPreview = createBookPreview({
      name, lang: contentLang, draft: editing.draft, localUrl: () => uploads.get('image')?.url,
      records,
      previewRequestForms: preview ? layouts.get('book')?.previewRequestForms : undefined,
      imageUrl:layouts.get('book')?.imageUrl, device, chooseDevice(value) { device = value; }
    });
    return bookPreview.root;
  }

  function bookCoverFields() {
    const cover = group(name('bookCover'));
    const label = el('label', name('coverSize'));
    const size = el('select');
    size.name = size.dataset.fieldHelp = 'coverSize';
    for (const value of ['medium', 'large']) {
      const option = el('option', name(value));
      option.value = value;
      size.append(option);
    }
    size.value = editing.draft.coverSize === 'medium' ? 'medium' : 'large';
    size.addEventListener('change', () => setValue(editing.draft, 'coverSize', size.value));
    label.append(size, el('small', name('coverLayout'), 'hint'));
    cover.append(photo('image'), label, input(editing.draft[contentLang], 'photo', 'photo', { lang: contentLang }), showBookPreview());
    return cover;
  }

  function languageSwitch() {
    const bar = el('div', undefined, 'languages');
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', t('editLanguage'));
    for (const locale of locales) {
      const toggle = button(locale === 'en' ? 'English' : 'Italiano', () => {
        contentLang = locale;
        render();
        root.querySelector('[data-copy-lang="' + locale + '"]').focus();
      }, 'quiet');
      toggle.lang = locale;
      toggle.dataset.copyLang = locale;
      toggle.setAttribute('aria-pressed', String(locale === contentLang));
      bar.append(toggle);
    }
    return bar;
  }

  function fieldShortcut(icon, label, selector) {
    return actionButton(icon, label, event => {
      const focus = () => root.querySelector(selector)?.focus();
      const dialog = event.currentTarget.closest('dialog[open]');
      if (dialog) {
        dialog.addEventListener('close', focus, {once:true});
        dialog.close();
      } else focus();
    }, 'quiet');
  }

  function publishedOfferCards() {
    return publishedRecords(records,'offer')
      .map(offer => {
        const copy = offer.published[contentLang];
        return {offer, title:plainText(copy?.title,{media:false}) || offer.item_key, subtitle:plainText(copy?.sub,{media:false})};
      });
  }

  function offerBlockSummary(id) {
    if (id !== 'listing') return;
    const cards = publishedOfferCards();
    const summary = el('span',undefined,'offer-listing-summary');
    summary.lang = cards.length ? contentLang : language();
    if (!cards.length) summary.textContent = t('noPublishedOffers');
    for (const {title,subtitle} of cards) summary.append(el('span',[title,subtitle].filter(Boolean).join(' · ')));
    return summary;
  }

  function offerListing() {
    const cards = publishedOfferCards();
    if (!cards.length) return el('p',t('noPublishedOffers'),'hint');
    const list = el('ul',undefined,'records cms-site-tree');
    for (const {offer,title,subtitle} of cards) {
      const row = el('li',undefined,'record place-record');
      const text = el('div');
      text.lang = contentLang;
      text.append(el('strong',title));
      if (subtitle) text.append(el('p',subtitle,'meta'));
      const edit = actionButton('edit', t('edit'), () => {
        if (!pending && !uploadIssue() && canLeave()) open(offer,'offer',contentLang);
      });
      edit.dataset.editListedOffer = offer.item_key;
      edit.setAttribute('aria-label',t('edit') + ' · ' + title);
      edit.disabled = pending || Boolean(uploadIssue());
      row.append(text,edit);
      list.append(row);
    }
    return list;
  }

  function nativeFields(section) {
    const copy = editing.draft[contentLang];
    const fields = [];
    const details = pageDetailFields[layoutKind];
    const firstDetail = section.fields.find(key => details.includes(key));
    if (firstDetail) fields.push(fieldShortcut('edit', t('pageDetails'), '.page-settings [name="' + firstDetail + '"]'));
    if (layoutKind === 'home' && section.id === 'hero') fields.push(fieldShortcut('image', name('image'), '[data-upload="image"] input[name="image"]'));
    for (const key of section.fields) {
      if (details.includes(key) || layoutKind !== 'home' && !(key in copy) || editing.kind === 'book' && key === 'photo') continue;
      fields.push(Array.isArray(copy[key]) ? arrayInput(copy,key,contentLang) : input(copy,key,key,{
        lang:contentLang, fallback:key === 'featuredLabel' ? homeFeaturedLabel : '', hint:key === 'closing' ? 'closingHint' : ''
      }));
    }
    if (layoutKind === 'offers' && section.id === 'listing') fields.push(offerListing());
    if (section.id === 'cover' && !fields.length) fields.push(fieldShortcut('image', name('bookCover'), '[name="coverSize"]'));
    return fields;
  }

  function identifierField() {
    const id = el('input');
    id.name = 'item_key';
    id.dataset.fieldHelp = 'item_key';
    id.readOnly = editing.revision > 0;
    id.maxLength = 96;
    id.value = editing.item_key;
    id.addEventListener('input', () => setValue(editing, 'item_key', id.value));
    const idLabel = field(t('identifier'),id);
    if (!id.readOnly) idLabel.append(el('small', t('idHint'), 'hint'));
    return idLabel;
  }

  function pageDetails(placement) {
    const details = pageEditorSection(t('pageDetails'), 'page-details-heading', 'page-settings');
    const copy = editing.draft[contentLang];
    const [titleKey, descriptionKey] = pageDetailFields[layoutKind];
    const identity = el('div', undefined, 'page-settings-pair');
    identity.append(input(copy, titleKey, titleKey, {lang:contentLang, fallback:layoutKind === 'journal' ? copy.navJournal : ''}));
    if (sectionPaths[layoutKind]) {
      const address = el('input');
      address.readOnly = true;
      address.value = sectionPaths[layoutKind];
      identity.append(field(t('pageSlug'),address));
    } else if (layoutKind === 'article') {
      const locked = Boolean(editing.paths_locked || editing.published?.[contentLang]?.path);
      identity.append(input(copy, 'path', 'path', {lang:contentLang, readOnly:locked, hint:locked ? '' : 'articlePathHint'}));
    } else identity.append(identifierField());
    details.append(identity);
    if (descriptionKey) details.append(input(copy, descriptionKey, descriptionKey, {
      lang:contentLang, fallback:layoutKind === 'journal' ? copy.journalMeta : ''
    }));
    if (layoutKind !== 'journal' && layoutKind !== 'offer') details.append(identifierField());
    details.append(placement);
    return details;
  }

  function editFields(placement) {
    const form = el('form', undefined, 'page-editor');
    form.noValidate = true;
    form.addEventListener('submit', event => { event.preventDefault(); void save('draft'); });
    const fields = el('fieldset');
    fields.disabled = pending;
    fields.append(el('legend', t('cms'), 'sr'), languageSwitch(), pageDetails(placement));
    const shared = group(t('sharedSettings'), 'publication');
    for (const key of ['booking', 'waitlist', 'editions']) {
      if (!(key in editing.draft)) continue;
      if (key === 'editions') shared.append(arrayInput(editing.draft, key));
      else shared.append(input(editing.draft, key));
    }
    if (editing.kind !== 'book') for (const key of editablePhotoFields(editing)) shared.append(photo(key));
    const local = group(layoutKind === 'home' ? t('homeNavigationLabels') : t(contentLang === 'en' ? 'english' : 'italian'));
    const footer = layoutKind === 'home' && group(t('homeFooterNewsletter'));
    const sharedForm = layoutKind === 'home' && group(t('homeSharedFormLabels'));
    if (layoutKind === 'offer') {
      local.className = '';
      local.firstElementChild.className = 'sr';
    }
    const content = editing.draft[contentLang];
    // Hide the retired Offers cover in the editor while preserving its data in saved drafts.
    const preferred = ['title', 'sub', 'lede', 'desc', 'facts', 'homeSub', 'homePrice', 'homeDesc', 'description', 'path', 'opening', 'sections', 'closing', 'photo', 'heading', 'h1a', 'h1b', 'heroDek', 'titleA', 'titleB', 'dek'];
    const keys = [...new Set([...preferred, ...Object.keys(content)])].filter(key => key in content && !(editing.kind === 'home' && ['journalTitle','journalDescription'].includes(key)));
    const nativeKeys = new Set(templateSections[layoutKind]?.flatMap(section => section.fields));
    for (const key of keys) {
      if (nativeKeys.has(key) || pageDetailFields[layoutKind].includes(key)) continue;
      if (retiredFields[editing.kind]?.has(key) || editing.kind === 'book' && key === 'photo') continue;
      const target = footer && homeFooterFields.has(key) ? footer : sharedForm && homeSharedFormFields.has(key) ? sharedForm : local;
      if (Array.isArray(content[key])) { target.append(arrayInput(content, key, contentLang)); continue; }
      target.append(input(content, key, key, {lang:contentLang, hint:key === 'closing' ? 'closingHint' : ''}));
    }
    const layout = layouts.get(layoutKind);
    const body = layout ? layout.composition(form) : pageEditorSection(t('pageBlocks'), 'page-content-heading-offer', 'page-composition');
    if (editing.kind === 'book') body.firstElementChild.after(bookCoverFields());
    if (layoutKind !== 'journal') {
      for (const section of [local,footer,sharedForm,shared]) if (section?.childElementCount > 1) body.append(section);
    }
    fields.append(body);
    const actions = el('div', undefined, 'editor-actions');
    const draft = el('button', t('saveDraft'), 'secondary brand-button brand-button--secondary');
    draft.type = 'submit';
    actions.append(withActionIcon(draft, 'save'), actionButton('publish', t(layout ? 'publishPage' : 'publishCms'), () => save('publish'), 'primary brand-button'));
    if (publishedLayout(editing.published,layoutKind)) actions.append(actionButton('withdraw', t(layout ? 'withdrawPage' : 'unpublishCms'), () => save('unpublish'), 'danger brand-button brand-button--secondary'));
    fields.append(actions);
    form.append(fields);
    return form;
  }

  function render(focusHeading = false) {
    bookPreview = null;
    publication.stop();
    root.replaceChildren();
    if (!editing) { list(); return; }
    root.classList.add('editor');
    const head = el('div', undefined, 'section-head');
    const heading = el('h1', layoutKind === 'journal' ? t('journal') : title(editing)); heading.tabIndex = -1;
    const controls = el('div', undefined, 'actions');
    const previewLabel = (editing.kind === 'book' || editing.kind === 'page') && !preview ? name('bookPreview') : t(preview ? 'resumeEditing' : 'preview');
    controls.append(actionButton('back', t('returnContent'), back));
    if (!editing.archived) {
      const toggle = actionButton(preview ? 'edit' : 'preview', previewLabel, () => { preview = !preview; render(true); });
      toggle.dataset.action = 'preview'; controls.append(toggle);
    }
    head.append(heading, controls);
    root.append(head, releaseStatus(language()));
    const placement = !preview && !editing.archived
      ? contentPlacement({rows:records, row:editing, kind:layoutKind, lang:language(), t, title, markDirty})
      : null;
    if (writer) { root.append(draftStatus()); updateDraftStatus(); }
    if (editing.kind === 'book') root.append(publication.view(records.find(row => row.kind === 'book'), language(), contentLang, dirty));
    if (editing.kind === 'page') {
      if (editing.archived) {
        const restore = actionButton('restore', t('restorePage'), () => save('restore'));
        restore.dataset.action = 'restore'; root.append(restore);
      } else {
        if (editing.published?.slug) {
          const link = el('a', t('pageOpen'), 'brand-link');
          link.href = 'https://alchimiejourney.com/p/' + contentLang + '/' + encodeURIComponent(editing.published.slug) + '/';
          link.target = '_blank'; link.rel = 'noopener noreferrer'; root.append(link);
        }
        root.append(languageSwitch(), preview ? pageEditor.preview() : pageEditor.edit(placement));
      }
    } else if (preview) {
      const editor = layouts.get(layoutKind);
      const view = editing.kind === 'book' ? showBookPreview() : editor ? templatePreview({kind:layoutKind, draft:editing.draft, lang:contentLang,
        records, name, editor, device, chooseDevice(value) { device = value; }}) : offerPreview(editing.draft,contentLang,t);
      root.append(languageSwitch(), view);
    }
    else root.append(editFields(placement));
    for (const control of controls.children) control.disabled = pending;
    if (!pageEditor) updateUploadControls();
    if (focusHeading) heading.focus();
  }

  function withLock(value) {
    pending = value;
    lock(value);
    for (const control of root.querySelectorAll('button, form > fieldset')) control.disabled = value;
    for (const editor of root.querySelectorAll('.rich-editable')) editor.contentEditable = String(!value);
  }

  function showDraftIssue(issue) {
    contentLang = issue.lang || contentLang;
    preview = false;
    render();
    feedback(issue.key, 'error');
    if (issue.key === 'incompleteOfferFact') {
      root.querySelectorAll('[data-list="facts"] .cms-repeat')[issue.index]?.querySelector('[name="' + issue.field + '"]')?.focus();
    } else if (pageEditor || issue.id) {
      (pageEditor || layouts.get(layoutKind))?.showIssue(issue);
    } else {
      const section = templateSections[layoutKind]?.find(item => item.fields.includes(issue.field));
      if (section && !pageDetailFields[layoutKind].includes(issue.field)) layouts.get(layoutKind)?.showIssue({id:section.id, field:issue.field});
      const field = issue.field === 'sections' ? root.querySelector('[data-list="sections"] > button') :
        root.querySelector('[data-field="' + issue.field + '"]') || root.querySelector('[name="' + issue.field + '"]');
      field?.focus();
      if (issue.key === 'invalidCms' && field?.setCustomValidity && field.tagName !== 'BUTTON') {
        field.setCustomValidity(t('required'));
        field.reportValidity();
      }
    }
  }

  function saveBlock(action, id, layout) {
    return save(action, undefined, {id, layout});
  }

  function showPublicationResult(action) {
    if (!editing || !['publish','unpublish'].includes(action)) return;
    const notice = writer?.conflict ? root.querySelector('[data-draft-status] [role=status]') : document.getElementById('feedback');
    if (!notice?.textContent) return;
    notice.tabIndex = -1;
    notice.focus({preventScroll:true});
    notice.scrollIntoView({block:'center'});
  }

  async function save(action, replacement, block) {
    if (pending || !editing) return;
    if (writer?.conflict) {
      draftState = 'draftCollision';
      updateDraftStatus();
      showPublicationResult(action);
      return;
    }
    const position = root.querySelector('.cms-placement input[type=number]');
    if (!block && ['draft','publish'].includes(action) && position && !position.reportValidity()) return;
    const upload = uploadIssue();
    if (upload) {
      feedback(upload, upload === 'uploadingPhoto' ? undefined : 'error');
      showPublicationResult(action);
      return;
    }
    const withdrawPage = !block && editing.kind === 'page' && editing.published && ['unpublish','archive'].includes(action);
    if (withdrawPage && replacement === undefined) {
      const page = editing;
      withLock(true);
      let review;
      try {
        const impact = await withdrawalImpact(page);
        if (page === editing) review = {root, page, ...impact, t, title, action, dirty, confirm:target => void save(action,target)};
      } catch (error) { handleError(error); }
      finally { withLock(false); render(); }
      if (review) reviewWithdrawal(review);
      else showPublicationResult(action);
      return;
    }
    if (!withdrawPage && action === 'archive' && !window.confirm(t(dirty ? 'confirmArchiveEdits' : 'confirmArchivePage'))) return;
    if (!block && !withdrawPage && action === 'unpublish' && !window.confirm(t('confirmWithdraw'))) return;
    const key = editing.item_key || slug(editing.draft.en.title || editing.draft.it.title || '');
    const doc = prepareDocument(editing,key);
    if (!pattern.test(key)) {
      feedback('idInvalid', 'error');
      root.querySelector('[name="item_key"]').focus();
      return;
    }
    if (block && action === 'publish') {
      const blocks = block.layout === 'page' ? doc.blocks : templateBlocks(doc,block.layout);
      const selected = blocks.find(item => item.id === block.id);
      if (!selected) return;
      const issue = blockIssue([selected]);
      if (issue) {
        contentLang = issue.lang || contentLang;
        render(); (pageEditor || layouts.get(block.layout))?.showIssue(issue);
        feedback(issue.key,'error'); return;
      }
    } else if (action === 'publish') {
      const issue = preparePublication(editing,doc,layoutKind);
      if (issue) { showDraftIssue(issue); return; }
    }
    if (block && action === 'publish' && doc.editions?.some(item => item.starts_on && item.ends_on && item.ends_on < item.starts_on)) {
      showDraftIssue({key:'invalidDates',field:'ends_on'}); return;
    }
    const previousNotice = {draft:'editorialDraftSaved',publish:'publishedCms',unpublish:'withdrawnCms',archive:'archivedPage',restore:'restoredPage'}[action];
    const original = editing;
    const disabled = block ? [...root.querySelectorAll('button[disabled], form > fieldset[disabled]')] : [];
    const readOnly = block ? [...root.querySelectorAll('.rich-editable[contenteditable="false"]')] : [];
    withLock(true);
    feedback('saving');
    try {
      await writer?.pause();
      if (writer?.conflict) { feedback(); return; }
      const common = {item_key:key, expected_revision:editing.revision, document:doc};
      let saved;
      if (block) {
        saved = await rpc('admin_set_cms_block_publication', {...common, item_kind:editing.kind,
          block_field:templateBlockKey(block.layout), block_id:block.id, action});
      } else saved = await writeEdition(editing,layoutKind,common,action,replacement);
      if (!saved?.revision || !saved.draft) throw new Error('requestFailed');
      const unchangedBlock = block && action === 'publish' && Number.isInteger(saved.publication_version) &&
        saved.publication_version === editing.publication_version;
      remember(saved);
      writer?.clear(); writer?.dispose(); writer = null; draftState = '';
      editing = structuredClone(saved);
      if (store && !saved.archived) makeWriter();
      lastFocus = contentId(saved, layoutKind);
      dirty = false;
      clearUploads();
      pageEditor?.settle();
      for (const editor of layouts.values()) editor.settle();
      if (action === 'archive' || action === 'restore') {
        writer?.dispose(); writer = null;
        clearLayouts(); pageEditor?.dispose(); pageEditor = null;
        editing = null; trash = action === 'archive'; render();
        root.querySelector('[data-action=trash]')?.focus();
      }
      const pausedPublication = window.AlchimieConfig?.siteMaintenance && ['publish','unpublish'].includes(action);
      const editionNotice = unchangedBlock ? 'cmsBlockAlreadyPublished' : previousNotice;
      feedback(pausedPublication ? 'cmsSavedDuringMaintenance' : editionNotice);
    } catch (error) {
      if (error.status === 409 || error.code === 'PT409') {
        if (writer) { writer.collision(); dirty = true; } else feedback('cmsConflict', 'error');
      }
      else if (error.code === '22023') feedback('invalidCms', 'error');
      else if (['publish','unpublish'].includes(action)) {
        const status = Number.isInteger(error.status) ? 'HTTP ' + error.status : '';
        const code = /^(?:[A-Z0-9]{5}|PGRST[0-9]{3})$/.test(error.code || '') ? error.code : '';
        const reference = [status, code].filter(Boolean).join(' / ');
        handleError(error, reference ? 'cmsPublicationReference' : 'cmsPublicationUnconfirmed', {reference});
      } else handleError(error);
    } finally {
      writer?.resume();
      withLock(false);
      if (block && editing === original) {
        for (const control of disabled) control.disabled = true;
        for (const editor of readOnly) editor.contentEditable = 'false';
        (pageEditor || layouts.get(block.layout))?.showBlock(block.id);
      } else if (editing) render();
      showPublicationResult(action);
    }
  }

  return { load, render, reset, canLeave };
}
