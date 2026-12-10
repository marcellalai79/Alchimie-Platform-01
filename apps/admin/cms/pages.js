import { element as el } from '../dom.js';
import { withActionIcon } from '../action-icon.js';
import { publicMedia, rpc, uploadPhoto } from '../api.js';
import { richField, publicPreviewLinks } from '../rich-editor.js';
import { plainText, safeRichHref } from '../rich-text.mjs';
import { renderPageContent, safePageImage, validModuleKey } from '../page-blocks.mjs';
import { createMediaChooser } from '../media-library.js';
import { createPreviewViewport, previewDeviceButton, previewDevices } from '../preview-devices.js';
import { templateSections, templateBlocks, templateBlockKey } from '../template-sections.mjs';
import { blockTree, moveBlock, subtreeIds } from '../block-tree.mjs';
import { coverSources, fieldName, slug } from './cms-fields.js';
import { blockStatus, publishedLayout } from './block-state.mjs';
import { blockIdentity } from './block-identity.js';
import { createRequestFormPreview } from './request-form-preview.js';

const types = { text:'pageText', image:'pageImage', 'image-text':'pageImageText', quote:'pageQuote', button:'pageButton', 'request-form':'pageRequestForm' };
const fields = { text:['body'], image:['alt','caption'], 'image-text':['alt','caption','body'], quote:['body','attribution'], button:['label','href'], 'request-form':[] };
const labels = { body:'pageText', alt:'pageAlt', caption:'pageCaption', attribution:'pageAttribution', label:'pageLinkLabel', href:'pageLinkUrl' };
const max = { title:200, description:500, slug:80, body:20000, href:2048, alt:300, caption:300, label:300, attribution:300 };
const locales = ['en','it'];
const limit = 50;
const actionIcons = { insert:'add', addMediaAfter:'add', addChild:'add', openBlock:'arrow-right', previewBlock:'preview', remove:'trash', archive:'trash', draft:'save', unpublish:'withdraw', publishBlock:'publish', withdrawBlock:'withdraw', retryPhoto:'refresh', discardPhoto:'close' };
const treeCopy = {
  en:{
    parent:'Parent block', child:'Add child block', children:'Child blocks', publish:'Publish block', closeEditor:'Close editor',
    withdraw:'Withdraw block', withdrawBranch:'Withdraw block and children', root:'Page', absent:'Removed from the draft, still published',
    first:'Publish the page first.', parentFirst:'Publish the parent block first.', moveFirst:'Publish the new parent’s move first.',
    index:'Block index', choose:'Choose a block', open:'Open block'
  },
  it:{
    parent:'Blocco padre', child:'Aggiungi blocco figlio', children:'Blocchi figli', publish:'Pubblica blocco', closeEditor:'Chiudi editor',
    withdraw:'Ritira blocco', withdrawBranch:'Ritira il blocco e i suoi figli', root:'Pagina', absent:'Rimossi dalla bozza, ancora pubblicati',
    first:'Pubblica prima la pagina.', parentFirst:'Pubblica prima il blocco padre.', moveFirst:'Pubblica prima lo spostamento del nuovo blocco padre.',
    index:'Indice dei blocchi', choose:'Scegli un blocco', open:'Apri blocco'
  }
};
const hasImage = type => type === 'image' || type === 'image-text';

function makeBlock(type) {
  const values = Object.fromEntries(fields[type].map(key => [key, '']));
  return { id:crypto.randomUUID(), type, en:{ ...values }, it:{ ...values },
    ...(hasImage(type) ? { image:'', fit:'contain', size:'large' } : {}) };
}

function initialPageBlocks(template) {
  const order = template === 'story' ? ['text','image-text','quote','button'] : ['text','button'];
  const blocks = order.map(makeBlock);
  const cta = blocks.at(-1);
  cta.en = { label:'Explore offers', href:'/offers/?lang=en' };
  cta.it = { label:'Scopri le proposte', href:'/offers/?lang=it' };
  return blocks;
}

export function makePage() {
  return { schemaVersion:1, slug:'', en:{title:'',description:''}, it:{title:'',description:''}, blocks:initialPageBlocks('simple') };
}

export function pageIssue(doc) {
  if (typeof doc.slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(doc.slug) || doc.slug.length > max.slug) return { field:'slug', key:'pageAddressInvalid' };
  if (!doc.blocks.length) return { field:'addType', key:'pageMissingBlocks' };
  for (const lang of locales) {
    for (const key of ['title','description']) if (!doc[lang][key]?.trim()) return { lang, field:key, key:'required' };
  }
  return blockIssue(doc.blocks);
}

export function blockIssue(blocks) {
  for (const lang of locales) {
    for (const block of blocks) {
      if (block.type === 'section') continue;
      if (block.type === 'request-form' && !validModuleKey(block.moduleKey)) return {id:block.id,field:'moduleKey',key:'pageModuleChoose'};
      if (hasImage(block.type) && !safePageImage(block.image)) return { lang, id:block.id, field:'image', key:'pageInvalidPhoto' };
      for (const key of fields[block.type]) {
        if (key === 'caption' || key === 'attribution') continue;
        const value = block[lang][key] || '';
        if (key === 'body' && [...value].length > max.body) return { lang, id:block.id, field:key, key:'pageTextTooLong' };
        if (!plainText(value).trim()) return { lang, id:block.id, field:key, key:'required' };
        if (key === 'href' && !safeRichHref(value)) return { lang, id:block.id, field:key, key:'pageInvalidLink' };
      }
    }
  }
  return null;
}

function actionButton(label, action, fn, className = 'quiet') {
  const node = el('button', label, className);
  node.type = 'button';
  node.dataset.action = action;
  node.addEventListener('click', fn);
  return withActionIcon(node, actionIcons[action] || action);
}

function field(title, control) {
  const label = el('label');
  label.append(el('span', title), control);
  return label;
}

export function pageEditorSection(title, id, className) {
  const section = el('section', undefined, className);
  const heading = el('h2', title);
  heading.id = id;
  section.setAttribute('aria-labelledby', id);
  section.append(heading);
  return section;
}

function choice(name, options, value) {
  const control = el('select');
  control.name = name;
  for (const [id,label] of options) {
    const option = el('option', label);
    option.value = id;
    control.append(option);
  }
  control.value = value;
  return control;
}

export function createPageEditor({ row, t, language, contentLanguage, markDirty, save, saveBlock, previewBlock, handleError, templateKind, nativeFields, nativeSummary, onStructure, onUploads }) {
  const active = new Set();
  const uploads = new Map();
  const removed = [];
  let moduleList;
  let template = 'simple', templateEditable = !row().revision;
  let autoAddress = !row().draft.slug, device = 'iphone', disposed = false;
  let currentForm, structure, controls, uploadState, currentBlockId;
  const doc = () => row().draft;
  const displayName = key => fieldName(key, language());
  function touch() { templateEditable = false; markDirty(); }
  function updateButtons() {
    const unavailable = [...uploads.values()].some(job => job.state !== 'uploadedPhoto');
    for (const button of currentForm?.querySelectorAll('[data-page-save]') || []) button.disabled = unavailable;
    onUploads?.();
    if (controls?.template) controls.template.hidden = !templateEditable;
  }
  function dropUpload(id) {
    const job = uploads.get(id);
    if (job?.url) URL.revokeObjectURL(job.url);
    uploads.delete(id);
  }
  function settle() {
    for (const id of uploads.keys()) dropUpload(id);
    removed.length = 0;
    templateEditable = false;
  }

  function editField(owner, key, label, lang, changed = () => {}) {
    const input = el(key === 'description' ? 'textarea' : 'input');
    input.name = key;
    input.value = owner[key] || '';
    input.maxLength = max[key];
    if (lang) input.lang = lang;
    input.addEventListener('input', () => {
      owner[key] = input.value;
      changed(input);
      if (owner === doc() || locales.some(code => owner === doc()[code])) markDirty(); else touch();
      updateButtons();
    });
    return field(label, input);
  }

  function loadModules() {
    moduleList ??= rpc('admin_list_request_modules').then(rows => {
      if (!Array.isArray(rows)) throw new Error('requestFailed');
      return rows;
    }).catch(error => { moduleList = undefined; throw error; });
    return moduleList;
  }

  async function previewRequestForms(canvas, lang) {
    const slots = [...canvas.querySelectorAll('[data-preview-module]')];
    if (!slots.length) return;
    try {
      const modules = await loadModules();
      for (const slot of slots) {
        if (disposed || !slot.isConnected) continue;
        const key = slot.dataset.previewModule;
        const item = modules.find(row => row.module_key === key);
        if (!item?.draft) {
          slot.textContent = t('formPreviewMissing', {key});
          continue;
        }
        const form = createRequestFormPreview(item.draft, lang);
        form.classList.add('page-block');
        form.dataset.blockId = slot.dataset.blockId;
        slot.replaceWith(form);
      }
    } catch (error) {
      if (disposed || !canvas.isConnected) return;
      if (error.status === 401 || error.status === 403) { handleError(error); return; }
      for (const slot of slots) {
        const retry = actionButton(t('retry'), 'refresh', () => {
          retry.disabled = true;
          void previewRequestForms(canvas, lang);
        });
        slot.replaceChildren(el('p',t('formPreviewLoadError')), retry);
      }
    }
  }

  function modulePicker(block, changed) {
    const wrap = el('div', undefined, 'page-module-picker');
    const selector = choice('moduleKey', [], '');
    const status = el('small', '', 'hint');
    status.setAttribute('role','status');
    const retry = actionButton(t('retry'),'refresh',load);
    const manage = el('a',t('pageManageModules'),'brand-link');
    manage.href = '#request-modules';
    wrap.append(field(t('pageRequestForm'),selector),status,retry,manage);
    selector.addEventListener('change', () => {
      block.moduleKey = selector.value;
      touch(); changed(); updateButtons();
    });
    async function load() {
      retry.hidden = true; selector.disabled = true;
      status.textContent = t('loading');
      try {
        const rows = await loadModules();
        if (disposed) return;
        const options = [['',t('pageModuleChoose')]];
        for (const row of rows) {
          const label = row.draft[language()]?.title || row.module_key;
          options.push([row.module_key, row.published ? label : label + ' · ' + t('draft')]);
        }
        selector.replaceChildren(...options.map(([value,label]) => new Option(label,value)));
        selector.value = block.moduleKey || '';
        selector.disabled = !rows.length;
        status.textContent = !rows.length ? t('pageNoModules') : t('pageModuleVisibility');
      } catch (error) {
        if (disposed) return;
        status.textContent = t('requestFailed'); retry.hidden = false;
        if (error.status === 401 || error.status === 403) handleError(error);
      }
    }
    void load();
    return wrap;
  }

  function photos(block, lang, changed) {
    const group = el('div', undefined, 'page-photo');
    const status = el('span', '', 'hint');
    status.setAttribute('role','status');
    const thumb = el('img');
    thumb.alt = '';
    thumb.referrerPolicy = 'no-referrer';
    const file = el('input');
    file.type = 'file';
    file.name = 'image';
    file.accept = 'image/jpeg,image/png,image/webp';
    const retry = actionButton(t('retry'), 'retryPhoto', () => { const job = uploads.get(block.id); if (job) void upload(job); });
    const cancel = actionButton(displayName('discardUpload'), 'discardPhoto', () => {
      dropUpload(block.id); file.value = ''; refresh(); updateButtons();
    });
    function refresh() {
      const job = uploads.get(block.id);
      status.textContent = job?.state ? (job.state === 'uploadedPhoto' ? displayName('cmsPhotoReady') : t(job.state)) : '';
      retry.hidden = job?.state !== 'photoUploadFailed';
      cancel.hidden = !job || job.state === 'uploadedPhoto';
      const [src, fallback] = coverSources(block.image, job?.url);
      thumb.hidden = !src;
      thumb.onerror = fallback ? () => { thumb.onerror = null; thumb.src = fallback; } : null;
      if (src) thumb.src = src; else thumb.removeAttribute('src');
    }
    uploadState.set(block.id, refresh);
    async function upload(job) {
      job.state = 'uploadingPhoto';
      refresh(); updateButtons();
      try {
        const url = await uploadPhoto(job.file, job.id, job.retried);
        if (disposed || uploads.get(block.id) !== job) return;
        block.image = new URL(url).pathname;
        job.state = 'uploadedPhoto';
        markDirty();
        changed();
      } catch (error) {
        if (disposed || uploads.get(block.id) !== job) return;
        if (error.status === 401 || error.status === 403 || error.message === 'expired') handleError(error);
        job.retried = true;
        job.state = ['photoSize','photoType'].includes(error.message) ? error.message : 'photoUploadFailed';
      } finally {
        if (!disposed && uploads.get(block.id) === job) { uploadState.get(block.id)?.(); updateButtons(); }
      }
    }
    file.addEventListener('change', () => {
      const selected = file.files[0];
      if (!selected) return;
      dropUpload(block.id);
      const job = { id:crypto.randomUUID(), file:selected, url:selected.size <= 5 * 1024 * 1024 ? URL.createObjectURL(selected) : '', retried:false };
      uploads.set(block.id, job);
      touch();
      void upload(job);
    });
    const libraryBox = createMediaChooser({ t, label:t('mediaLibrary'), language:() => lang, type:'image', editorialOnly:true, choose(item) {
      const selected = safePageImage(new URL(item.url, publicMedia).pathname);
      if (!selected) return;
      dropUpload(block.id);
      file.value = '';
      block.image = selected;
      for (const locale of locales) {
        if (!block[locale].alt && item[locale]?.alt) block[locale].alt = item[locale].alt.slice(0, max.alt);
      }
      group.closest('[data-block-id]').querySelector('[name=alt]').value = block[lang].alt || '';
      touch(); changed(); refresh(); updateButtons();
    }});
    const actions = el('div', undefined, 'actions');
    actions.append(retry, cancel);
    group.append(thumb, libraryBox, field(t('uploadPhoto'), file), status, actions);
    const presentation = el('div', undefined, 'page-presentation');
    for (const [key,label,options] of [
      ['fit','pageFit',[['contain', t('pageContain')], ['cover', t('pageCover')]]],
      ['size','pageSize',[['medium', displayName('medium')], ['large', displayName('large')]]]
    ]) {
      const pick = choice(key, options, block[key]);
      pick.addEventListener('change', () => { block[key] = pick.value; touch(); updateButtons(); });
      presentation.append(field(t(label), pick));
    }
    group.append(presentation);
    refresh();
    return group;
  }

  function buildStructure() {
    const native = templateSections[templateKind] || [];
    const blocks = templateKind ? templateBlocks(doc(), templateKind) : doc().blocks;
    const isPublished = publishedLayout(row().published,templateKind);
    const published = isPublished ? (templateKind ? templateBlocks(row().published, templateKind) : row().published.blocks) : [];
    const blockName = block => block.type === 'section' ? native.find(item => item.id === block.id)?.[language()] || block.id : t(types[block.type]);
    const lang = contentLanguage();
    const copy = treeCopy[language()];
    const pageTitle = () => ['page','article'].includes(row().kind) ? doc()[lang]?.title || t(row().kind) : t(templateKind || row().kind);
    const siblingsOf = block => blocks.filter(other => (other.parentId || null) === (block.parentId || null));
    const section = pageEditorSection(t('pageBlocks'), 'page-content-heading-' + (templateKind || 'page'), 'page-composition');
    const jump = el('div', undefined, 'page-block-jump');
    const jumpSelect = choice('jumpBlock', [['',copy.choose]], '');
    const open = actionButton(copy.open, 'openBlock', () => focusBlock(jumpSelect.value), 'secondary brand-button brand-button--secondary');
    jumpSelect.addEventListener('change', () => { open.disabled = !jumpSelect.value; });
    jump.append(field(copy.index, jumpSelect),open);
    const list = el('div', undefined, 'page-block-list page-grid-row');
    list.setAttribute('role','list');
    const rootNode = el('details', undefined, 'page-tree-root page-grid');
    rootNode.open = true;
    const rootName = el('summary');
    const withdrawnDraft = el('section', undefined, 'page-unlisted-blocks');
    const entries = new Map();
    const watchWidth = new ResizeObserver(changes => {
      for (const {target} of changes) {
        if (!target.isConnected) watchWidth.unobserve(target);
        else entries.get(target.dataset.blockId)?.fitFields();
      }
    });
    let dragging;
    const announce = el('p', '', 'hint');
    announce.setAttribute('role','status');
    const undo = actionButton(t('pageUndo'), 'undo', () => {
      if (!removed.length) return;
      const {branch,beforeId} = removed.at(-1);
      if (branch.length + blocks.length > limit || branch.some(block => blocks.some(existing => existing.id === block.id))) return;
      removed.pop();
      const before = blocks.findIndex(block => block.id === beforeId && (block.parentId ?? null) === (branch[0].parentId ?? null));
      blocks.splice(before < 0 ? blocks.length : before, 0, ...branch);
      refreshStructure(branch[0].id);
      announce.textContent = '';
    });
    undo.hidden = !removed.length;
    const palette = el('div', undefined, 'page-insert');
    const type = choice('addType', Object.entries(types).map(([id,key]) => [id,t(key)]), 'text');
    let before = null, insertParent = null;
    function insertBlock(block) {
      if (blocks.length >= limit) { announce.textContent = t('pageLimit'); return; }
      palette.closest('dialog[open]')?.close();
      if (insertParent) block.parentId = insertParent;
      const index = before ? blocks.findIndex(item => item.id === before) : -1;
      blocks.splice(index < 0 ? blocks.length : index, 0, block);
      active.add(block.id);
      before = null;
      refreshStructure(block.id);
    }
    const add = actionButton(t('pageAdd'), 'add', () => insertBlock(type.value.startsWith('section:')
      ? {type:'section', id:type.value.slice(8)} : makeBlock(type.value)), 'secondary brand-button brand-button--secondary');
    const fromLibrary = createMediaChooser({ t, language:() => lang, label:t('mediaAddBlock'), choose(item) {
      const path = item.kind !== 'external' && item.media_type === 'image' && safePageImage(new URL(item.url).pathname);
      const block = makeBlock(path ? 'image' : 'button');
      if (path) block.image = path;
      for (const locale of locales) {
        const copy = item[locale];
        if (path) block[locale].alt = (copy?.alt || '').slice(0,max.alt);
        else block[locale] = {label:(copy?.title || item.name).slice(0,max.label), href:item.url};
      }
      insertBlock(block);
    }});
    palette.append(field(t('pageBlockType'), type), add, fromLibrary);
    function showPalette(node, nextId, parentId) {
      before = nextId || null;
      insertParent = parentId || null;
      fromLibrary.open = false;
      node.after(palette);
      type.focus();
    }

    function place(block, parentId, beforeId, focusControl) {
      const next = moveBlock(blocks, block.id, parentId || null, beforeId || null);
      // Keep active field and upload handlers bound to their original draft objects.
      const originals = new Map(blocks.map(item => [item.id,item]));
      if (parentId) block.parentId = parentId; else delete block.parentId;
      blocks.splice(0, blocks.length, ...next.map(item => originals.get(item.id)));
      refreshStructure(block.id, focusControl);
      const siblings = siblingsOf(block);
      announce.textContent = t('pagePosition', {type:blockName(block), position:siblings.indexOf(block)+1, total:siblings.length});
    }

    function updatePlacement(entry, block) {
      const span = block.gridSpan ?? 12;
      entry.dataset.gridSpan = span;
      entry.toggleAttribute('data-new-row', block.newRow === true);
      entry.style.setProperty('--cms-block-span', String(span));
    }

    function gridControls(block) {
      const group = el('div', undefined, 'page-grid-settings');
      const width = choice('gridSpan', Array.from({length:12}, (_, i) => [i+1, String(i+1)]), block.gridSpan ?? 12);
      const start = el('input');
      start.type = 'checkbox';
      start.name = 'newRow';
      start.checked = block.newRow === true;
      const startLabel = el('label', undefined, 'checkbox');
      startLabel.append(start, el('span', t('pageNewRow')));
      const hint = el('p', t('pageGridHint'), 'hint');
      hint.id = 'grid-hint-' + (templateKind || 'page') + '-' + block.id;
      for (const control of [width,start]) control.setAttribute('aria-describedby',hint.id);
      width.addEventListener('change', () => {
        const span = Number(width.value);
        if (span === 12) delete block.gridSpan; else block.gridSpan = span;
      });
      start.addEventListener('change', () => {
        if (start.checked) block.newRow = true; else delete block.newRow;
      });
      group.addEventListener('change', event => {
        const view = entries.get(block.id);
        updatePlacement(view.entry, block);
        view.fitFields(event.target);
        if (templateKind) {
          const key = templateBlockKey(templateKind);
          // Restoring an implicit published layout should also clear its draft change.
          const inherited = !Object.hasOwn(row().published ?? {}, key) && blocks.length === native.length &&
            blocks.every((entry, i) => entry.type === 'section' && entry.id === native[i].id && Object.keys(entry).length === 2);
          if (inherited) delete doc()[key]; else doc()[key] = blocks;
        }
        touch();
        onStructure?.();
        updateButtons();
      });
      group.append(field(t('pageGridSpan'), width), startLabel, hint);
      return group;
    }

    function publicationButton(action, block) {
      const publishing = action === 'publish';
      let label = copy.publish;
      if (!publishing) label = published.some(item => item.parentId === block.id) ? copy.withdrawBranch : copy.withdraw;
      const button = actionButton(label, publishing ? 'publishBlock' : 'withdrawBlock',
        () => void saveBlock(action, block.id, templateKind || 'page'));
      button.dataset.itemBlock = block.id;
      return button;
    }
    function previewButton(block, published = false) {
      const button = actionButton(undefined, 'previewBlock', event => {
        previewBlock({id:block.id, layout:templateKind || 'page', published, trigger:event.currentTarget});
      }, 'quiet page-card-preview');
      button.append(el('span', t('previewAction')));
      button.dataset.previewBlock = block.id;
      button.setAttribute('aria-haspopup','dialog');
      return button;
    }
    function publicationIssue(block, liveBranch) {
      if (!isPublished) return copy.first;
      if (!block.parentId) return '';
      if (!published.some(item => item.id === block.parentId)) return copy.parentFirst;
      return liveBranch?.has(block.parentId) ? copy.moveFirst : '';
    }

    function buildEntry(block) {
      const entry = el('div', undefined, 'page-entry page-grid-cell');
      updatePlacement(entry, block);
      entry.dataset.blockId = block.id;
      entry.dataset.blockType = block.type;
      entry.setAttribute('role','listitem');
      const detail = el('details', undefined, 'page-block-details');
      detail.open = active.has(block.id);
      const summary = el('summary');
      const name = el('strong', '', 'page-block-name');
      const type = withActionIcon(el('span', undefined, 'page-block-type'), 'block-' + block.type);
      const typeLabel = el('span');
      type.append(typeLabel);
      const excerpt = el('span', '', 'page-block-excerpt meta');
      const jumpOption = new Option('',block.id);
      const state = el('span', '', 'page-node-state');
      function updateState() {
        state.textContent = t(blockStatus(block,doc(),row().published,blocks,published,native.find(section => section.id === block.id),templateKind));
      }
      summary.append(type, name, excerpt, state);
      const description = block.type === 'section' && nativeSummary?.(block.id);
      if (description) summary.append(description);
      const area = el('div', undefined, 'page-block-fields');
      const content = el('div', undefined, 'page-block-content');
      const dialog = el('dialog', undefined, 'page-block-dialog');
      const dialogTitle = el('h3');
      dialogTitle.id = 'edit-block-' + (templateKind || 'page') + '-' + block.id;
      dialog.setAttribute('aria-labelledby', dialogTitle.id);
      const dialogHeader = el('header');
      dialogHeader.append(dialogTitle, actionButton(copy.closeEditor, 'close', () => dialog.close()));
      dialog.append(dialogHeader);
      const preview = previewBlock && previewButton(block);
      const expand = actionButton(t('edit'), 'edit', () => fitFields(expand), 'quiet page-edit-compact');
      expand.setAttribute('aria-haspopup','dialog');
      function fitFields(control) {
        if (!entry.isConnected || !detail.open || !entry.clientWidth) return;
        const focused = control || (area.contains(document.activeElement) ? document.activeElement : null);
        if (getComputedStyle(expand).display === 'none') {
          if (dialog.open) {
            detail.append(area);
            dialog.close();
            (focused || summary).focus();
          }
          if (preview && area.contains(content) && area.firstElementChild !== preview) area.prepend(preview);
        } else if (focused && !dialog.matches(':modal')) {
          if (dialog.open) dialog.close();
          if (preview) dialog.append(preview);
          dialog.append(area);
          dialog.showModal();
          const firstField = [...content.querySelectorAll('input,textarea,select,button,summary,[contenteditable=true]')]
            .find(node => !node.disabled && !node.closest('.rich-toolbar') && node.getClientRects().length);
          (area.contains(focused) ? focused : firstField || dialogHeader.querySelector('button')).focus();
        } else if (preview?.parentElement === area && !dialog.open) {
          entry.insertBefore(preview, insert);
        }
      }
      dialog.addEventListener('close', () => {
        if (!dialog.open && preview?.parentElement === dialog) entry.insertBefore(preview, insert);
        if (dialog.open || area.parentElement !== dialog) return;
        detail.append(area);
        detail.open = false;
        summary.focus();
      });
      const actions = el('div', undefined, 'actions page-block-actions');
      const branch = el('details', undefined, 'page-branches page-grid');
      branch.open = true;
      const branchName = el('summary');
      const children = el('div', undefined, 'page-block-children page-grid-row');
      children.setAttribute('role','list');
      branch.append(branchName, children);
      const parent = choice('blockParent', [], '');
      parent.addEventListener('focus', () => {
        for (const option of parent.options) {
          if (option.value) option.textContent = entries.get(option.value).jumpOption.textContent;
        }
      });
      parent.addEventListener('change', () => place(block, parent.value, null, parent));
      function index() { return blocks.indexOf(block); }
      const up = actionButton(t('pageUp'), 'up', () => move(-1));
      const down = actionButton(t('pageDown'), 'down', () => move(1));
      const handle = withActionIcon(el('span', undefined, 'page-drag-handle'), 'grip');
      handle.title = t('pageDrag');
      handle.setAttribute('aria-hidden', 'true');
      handle.addEventListener('pointerdown', event => {
        if (event.button !== 0 || !event.isPrimary) return;
        dragging = {target:null, pointer:event.pointerId};
        handle.setPointerCapture(event.pointerId);
        entry.classList.add('is-dragging');
        event.preventDefault();
      });
      handle.addEventListener('pointermove', event => {
        if (dragging?.pointer !== event.pointerId) return;
        const hovered = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-block-id]');
        dragging.target?.classList.remove('drag-target');
        dragging.target = hovered && !entry.contains(hovered) && list.contains(hovered) ? hovered : null;
        dragging.target?.classList.add('drag-target');
        if (event.clientY < 56) window.scrollBy(0, -22);
        else if (event.clientY > window.innerHeight - 56) window.scrollBy(0, 22);
      });
      const finishDrag = event => {
        if (dragging?.pointer !== event.pointerId) return;
        const target = dragging.target;
        target?.classList.remove('drag-target');
        entry.classList.remove('is-dragging');
        dragging = null;
        if (event.type === 'pointerup' && target) {
          const other = blocks.find(item => item.id === target.dataset.blockId);
          if (!other) return;
          const siblings = siblingsOf(other);
          const to = siblings.indexOf(other);
          const from = siblings.indexOf(block);
          const next = from >= 0 && from < to ? siblings[to + 1] : other;
          place(block, other.parentId, next?.id);
        }
      };
      for (const event of ['pointerup','pointercancel','lostpointercapture']) handle.addEventListener(event, finishDrag);
      function move(by) {
        const siblings = siblingsOf(block);
        const start = siblings.indexOf(block);
        if (!siblings[start + by]) return;
        place(block, block.parentId, siblings[start + (by === -1 ? -1 : 2)]?.id);
      }
      const duplicate = actionButton(t('pageDuplicate'), 'duplicate', () => {
        const ids = subtreeIds(blocks, block.id);
        if (blocks.length + ids.size > limit) { announce.textContent = t('pageLimit'); return; }
        const copies = [block, ...blocks.filter(item => item !== block && ids.has(item.id))].map(item => structuredClone(item));
        if (copies.some(item => item.type === 'section')) return;
        const replacements = new Map(copies.map(item => [item.id, crypto.randomUUID()]));
        for (const item of copies) {
          item.id = replacements.get(item.id);
          if (replacements.has(item.parentId)) item.parentId = replacements.get(item.parentId);
        }
        blocks.splice(index() + 1, 0, ...copies);
        active.add(copies[0].id);
        refreshStructure(copies[0].id);
      });
      const remove = actionButton(t('pageRemove'), 'remove', () => {
        const i = index();
        const ids = subtreeIds(blocks, block.id);
        if (native.some(item => item.required && ids.has(item.id))) return;
        const branch = [block, ...blocks.filter(item => item !== block && ids.has(item.id))];
        const siblings = siblingsOf(block);
        const beforeId = siblings[siblings.indexOf(block)+1]?.id;
        blocks.splice(0,blocks.length,...blocks.filter(item => !ids.has(item.id)));
        removed.push({branch,beforeId});
        for (const id of ids) { active.delete(id); dropUpload(id); }
        refreshStructure(blocks[Math.min(i,blocks.length - 1)]?.id);
        announce.textContent = t('pageBlockRemoved');
        undo.focus();
      });
      const publish = publicationButton('publish',block);
      const withdraw = publicationButton('unpublish',block);
      const publicationHint = el('p', '', 'hint');
      actions.append(up, down);
      if (block.type !== 'section') actions.append(duplicate);
      if (!native.some(item => item.id === block.id && item.required)) actions.append(remove);
      const addChild = actionButton(copy.child, 'addChild', () => showPalette(actions, null, block.id));
      actions.append(addChild);
      actions.append(actionButton(t('mediaAddBlockAfter'), 'addMediaAfter', () => {
        const siblings = siblingsOf(block);
        showPalette(actions, siblings[siblings.indexOf(block)+1]?.id, block.parentId);
        fromLibrary.open = true;
        fromLibrary.querySelector('summary').focus();
      }));
      if (saveBlock) actions.append(publish,withdraw);
      function updateIdentity() {
        const info = blockIdentity(block,templateKind || 'page',doc(),lang,t);
        const context = entry.dataset.blockPosition + '. ' + info.label;
        const distinctType = info.type !== info.label ? info.type : '';
        name.textContent = context;
        typeLabel.textContent = distinctType;
        excerpt.textContent = info.excerpt || '';
        excerpt.hidden = !info.excerpt;
        const optionLabel = [context,distinctType,info.excerpt].filter(Boolean).join(' · ');
        if (optionLabel !== jumpOption.textContent) {
          jumpOption.textContent = optionLabel;
          dialogTitle.textContent = [context,distinctType].filter(Boolean).join(' · ');
          for (const button of [publish, withdraw]) button.setAttribute('aria-label',button.textContent + ' · ' + context);
          if (preview) {
            preview.title = t('previewBlock') + ' · ' + context;
            preview.setAttribute('aria-label', preview.title);
          }
        }
      }
      function mount() {
        if (area.childNodes.length) return;
        area.append(content,field(copy.parent, parent),gridControls(block),actions,publicationHint);
        if (block.type === 'section') {
          content.append(...nativeFields(native.find(section => section.id === block.id)));
          return;
        }
        if (block.type === 'request-form') content.append(modulePicker(block,updateIdentity));
        if (hasImage(block.type)) content.append(photos(block,lang,updateIdentity));
        for (const key of fields[block.type]) {
          const label = t(labels[key]);
          if (key === 'body') {
            const rich = richField({ name:key, label, lang, value:block[lang][key], maxLength:max.body, t,
              onInput(value) { block[lang][key] = value; touch(); updateIdentity(); updateButtons(); } });
            content.append(rich.root);
          } else {
            const control = editField(block[lang], key, label, lang, updateIdentity);
            content.append(control);
            if (key === 'href') {
              content.append(createMediaChooser({ t, language:() => lang, label:t('mediaChooseLink'), choose(item) {
                const address = control.querySelector('input');
                address.value = item.url;
                address.dispatchEvent(new Event('input', { bubbles:true }));
              }}));
            }
          }
        }
      }
      detail.addEventListener('toggle', () => {
        if (!entry.isConnected) return;
        if (detail.open) {
          active.add(block.id);
          // A language switch rebuilds the open details. Mount its editors after
          // attachment so nested details participate in layout and accessibility.
          mount();
          if (document.activeElement === summary) markCurrent(block.id);
          fitFields(document.activeElement === summary ? summary : null);
        } else {
          active.delete(block.id);
          if (preview?.parentElement === area) entry.insertBefore(preview, insert);
        }
      });
      detail.append(summary, expand, area, dialog);
      const insert = actionButton(t('pageInsert'), 'insert', () => {
        const siblings = siblingsOf(block);
        showPalette(entry, siblings[siblings.indexOf(block) + 1]?.id, block.parentId);
      });
      entry.append(handle, detail);
      if (preview) entry.append(preview);
      entry.append(insert, branch);
      function update(all, siblingIndex, siblingCount, childCount) {
        updateState();
        branch.hidden = !childCount;
        branchName.textContent = copy.children + ' (' + childCount + ')';
        up.disabled = siblingIndex === 0;
        down.disabled = siblingIndex === siblingCount - 1;
        const ids = subtreeIds(blocks, block.id);
        const nativeChild = native.some(item => ids.has(item.id));
        duplicate.disabled = nativeChild || blocks.length + ids.size > limit;
        remove.disabled = native.some(item => item.required && ids.has(item.id));
        addChild.disabled = blocks.length >= limit;
        parent.replaceChildren();
        for (const [id,label] of [['',pageTitle()], ...all]) {
          if (ids.has(id)) continue;
          const option = el('option',label);
          option.value = id; parent.append(option);
        }
        parent.value = block.parentId || '';
        const live = published.some(item => item.id === block.id);
        const publishIssue = publicationIssue(block, live ? subtreeIds(published,block.id) : null);
        publish.disabled = Boolean(publishIssue);
        withdraw.hidden = !live;
        publicationHint.textContent = publishIssue;
        publicationHint.hidden = !saveBlock || !publicationHint.textContent;
        publish.title = publishIssue;
      }
      return {entry, detail, children, summary, mount, update, updateIdentity, updateState, parent, fitFields, jumpOption};
    }
    function sync() {
      const positions = new Map();
      const tree = blockTree(blocks);
      function layOut(nodes, container, prefix) {
        let cursor = container.firstElementChild;
        nodes.forEach(({block, children, depth}, index) => {
          let view = entries.get(block.id);
          if (!view) {
            view = buildEntry(block);
            entries.set(block.id, view);
            watchWidth.observe(view.entry);
          }
          if (view.entry !== cursor) container.insertBefore(view.entry, cursor);
          const number = prefix + (index + 1);
          view.entry.dataset.blockPosition = number;
          view.updateIdentity();
          positions.set(block.id, { number, index, total:nodes.length, children:children.length });
          view.entry.toggleAttribute('data-deep',depth >= 3);
          layOut(children,view.children,number + '.');
          cursor = view.entry.nextElementSibling;
        });
      }
      layOut(tree,list,'');
      for (const [id,view] of entries) if (!blocks.some(block => block.id === id)) {
        watchWidth.unobserve(view.entry);
        view.entry.remove(); entries.delete(id); uploadState.delete(id);
      }
      const blockById = new Map(blocks.map(block => [block.id,block]));
      const all = [...positions.keys()].map(id => [id,entries.get(id).jumpOption.textContent]);
      for (const [id,pos] of positions) entries.get(id).update(all,pos.index,pos.total,pos.children);
      const selected = jumpSelect.value || currentBlockId;
      jumpSelect.replaceChildren(new Option(copy.choose,''), ...[...positions.keys()].map(id => entries.get(id).jumpOption));
      jumpSelect.value = entries.has(selected) ? selected : '';
      open.disabled = !jumpSelect.value;
      jump.hidden = !blocks.length;
      entries.get(currentBlockId)?.entry.setAttribute('data-current-block','');
      rootName.textContent = copy.root + ' · ' + pageTitle();
      withdrawnDraft.replaceChildren();
      const missing = published.filter(block => !blockById.has(block.id));
      withdrawnDraft.hidden = !missing.length || !saveBlock;
      if (!withdrawnDraft.hidden) {
        withdrawnDraft.append(el('h3',copy.absent));
        for (const block of missing) {
          const line = el('div', undefined, 'actions');
          const button = publicationButton('unpublish',block);
          const info = blockIdentity(block,templateKind || 'page',row().published,lang,t);
          line.append(el('span', [...new Set([info.label,info.type,info.excerpt])].filter(Boolean).join(' · ')));
          if (previewBlock) {
            const preview = previewButton(block,true);
            preview.setAttribute('aria-label', t('previewBlock') + ' · ' + info.label);
            line.append(preview);
          }
          line.append(button);
          withdrawnDraft.append(line);
        }
      }
      for (const option of type.querySelectorAll('[data-native]')) option.remove();
      for (const section of native.filter(section => !blocks.some(block => block.id === section.id))) {
        const option = el('option',section[language()]);
        option.value = 'section:' + section.id; option.dataset.native = ''; type.append(option);
      }
      undo.hidden = !removed.length;
      const restore = removed.at(-1)?.branch || [];
      undo.disabled = blocks.length + restore.length > limit || restore.some(item => blockById.has(item.id));
      add.disabled = blocks.length >= limit;
    }
    function refreshStructure(focusId, focusControl) {
      if (templateKind) doc()[templateBlockKey(templateKind)] = blocks;
      touch();
      onStructure?.();
      before = null;
      insertParent = null;
      section.append(palette);
      sync(); updateButtons();
      const view = entries.get(focusId);
      if (view) {
        for (let ancestor = view.entry.parentElement.closest('details'); ancestor; ancestor = ancestor.parentElement.closest('details')) ancestor.open = true;
      }
      (focusControl || view?.summary || type).focus();
      if (focusControl) view?.fitFields(focusControl);
    }
    const beforeFirst = actionButton(t('pageInsert'), 'insert', () => showPalette(beforeFirst, blocks.find(block => !block.parentId)?.id));
    const status = el('div', undefined, 'page-block-status'); status.append(announce, undo);
    rootNode.append(rootName,beforeFirst,list);
    section.append(jump,rootNode,status,palette,withdrawnDraft);
    for (const event of ['input','change']) section.addEventListener(event, e => {
      const node = e.target.closest('[data-block-id]');
      const view = entries.get(node?.dataset.blockId);
      view?.updateState();
      if (node?.dataset.blockType === 'section') view?.updateIdentity();
    });
    function updateTitle() {
      rootName.textContent = copy.root + ' · ' + pageTitle();
      for (const view of entries.values()) if (view.parent.options[0]) view.parent.options[0].textContent = pageTitle();
    }
    if (templateKind) currentForm.addEventListener('input', event => {
      if (!event.target.closest('.page-settings')) return;
      const field = event.target.name;
      const owner = native.find(block => block.fields.includes(field));
      const view = entries.get(owner?.id);
      view?.updateState();
      view?.updateIdentity();
      if (field === 'title') updateTitle();
    });
    sync();
    function markCurrent(id) {
      entries.get(currentBlockId)?.entry.removeAttribute('data-current-block');
      currentBlockId = id;
      entries.get(id).entry.setAttribute('data-current-block','');
      jumpSelect.value = id;
      open.disabled = false;
    }
    function show(id) {
      const view = entries.get(id);
      if (!view) return;
      rootNode.open = true;
      for (let ancestor = view.entry.parentElement.closest('.page-branches'); ancestor; ancestor = ancestor.parentElement.closest('.page-branches')) ancestor.open = true;
      active.add(id); view.detail.open = true; view.mount();
      markCurrent(id);
      return view.summary;
    }
    function focusBlock(id) {
      const summary = show(id);
      if (!summary) return;
      summary.focus();
      entries.get(id).fitFields(summary);
    }
    return {section, updateTitle, show, focusBlock};
  }

  function edit(placement) {
    currentForm = el('form', undefined, 'page-editor');
    currentForm.dataset.pageEditor = '';
    currentForm.noValidate = true;
    currentForm.addEventListener('submit', event => { event.preventDefault(); void save('draft'); });
    uploadState = new Map();
    controls = {};
    const fieldset = el('fieldset');
    fieldset.append(el('legend', t('page'), 'sr'));
    const lang = contentLanguage(), page = doc();
    const initial = choice('pageTemplate', [['simple',t('pageSimple')],['story',t('pageStory')]], template);
    controls.template = field(t('pageTemplate'), initial);
    controls.template.hidden = !templateEditable;
    initial.addEventListener('change', () => {
      if (!templateEditable) return;
      template = initial.value;
      page.blocks = initialPageBlocks(template);
      active.clear(); markDirty();
      const next = buildStructure();
      structure.section.replaceWith(next.section); structure = next;
    });
    const settings = pageEditorSection(t('pageDetails'), 'page-details-heading', 'page-settings');
    const address = editField(page,'slug',t('pageSlug'),null, () => { autoAddress = !page.slug; updatePath(); });
    const addressInput = address.querySelector('input');
    addressInput.readOnly = Boolean(row().paths_locked || row().published);
    const path = el('small', '', 'hint');
    function updatePath() { path.textContent = '/p/' + lang + '/' + (page.slug || '…') + '/'; }
    updatePath(); address.append(path);
    const title = editField(page[lang], 'title', t('pageTitle'), lang, () => {
      if (autoAddress && !addressInput.readOnly) { page.slug = slug(page.en.title || page.it.title || ''); addressInput.value = page.slug; updatePath(); }
      const heading = currentForm.closest('#cms')?.querySelector('.section-head h1');
      if (heading) heading.textContent = page[lang].title || page[language()].title || t('unnamedPage');
      structure?.updateTitle();
    });
    const identity = el('div', undefined, 'page-settings-pair');
    identity.append(title, address);
    settings.append(identity, editField(page[lang], 'description', t('pageDescription'), lang), controls.template, placement);
    const menu = el('input'); menu.type = 'checkbox'; menu.name = 'showInMenu'; menu.checked = page.showInMenu === true;
    menu.addEventListener('change', () => { page.showInMenu = menu.checked; markDirty(); });
    const menuLabel = el('label', undefined, 'checkbox'); menuLabel.append(menu, el('span', t('pageShowInMenu')));
    settings.append(menuLabel);
    structure = buildStructure();
    const actions = el('div', undefined, 'editor-actions');
    const options = [['draft','saveDraft'],['publish','publishPage']];
    if (row().published) options.push(['unpublish','withdrawPage']);
    options.push(['archive','archivePage']);
    for (const [act,key] of options) {
      const style = act === 'publish' ? 'primary brand-button' : 'secondary brand-button brand-button--secondary';
      const button = actionButton(t(key),act,() => void save(act),style);
      button.dataset.pageSave = '';
      if (act === 'archive') button.hidden = !row().revision;
      actions.append(button);
    }
    fieldset.append(settings, structure.section, actions); currentForm.append(fieldset);
    updateButtons();
    return currentForm;
  }

  function preview() {
    const lang = contentLanguage();
    const section = el('section', undefined, 'book-preview page-preview');
    const toggles = el('div', undefined, 'languages book-devices');
    toggles.setAttribute('role','group'); toggles.setAttribute('aria-label', displayName('bookPreview'));
    const canvas = el('div', undefined, 'book-screen');
    canvas.innerHTML = renderPageContent(doc(), lang, { preview:true, siteSettings:window.AlchimieSiteSettings,
      imageUrl:(path, block) => coverSources(path, uploads.get(block.id)?.url)[0] });
    const byId = new Map(doc().blocks.map(block => [block.id,block]));
    for (const img of canvas.querySelectorAll('img')) {
      const block = byId.get(img.closest('[data-block-id]').dataset.blockId);
      const [,fallback] = coverSources(block.image, uploads.get(block.id)?.url);
      if (fallback) img.addEventListener('error', () => { img.src = fallback; }, {once:true});
    }
    publicPreviewLinks(canvas);
    void previewRequestForms(canvas, lang);
    const viewport = createPreviewViewport(canvas,'book-viewport',displayName('bookPreview'));
    function switchDevice(id) {
      device = id;
      for (const button of toggles.children) button.setAttribute('aria-pressed', String(button.dataset.device === id));
      viewport.scrollTop = 0;
      viewport.setWidth(previewDevices.find(option => option.id === id).width);
    }
    for (const option of previewDevices) toggles.append(previewDeviceButton(option, displayName, switchDevice));
    section.append(toggles, viewport); switchDevice(device);
    return section;
  }
  function showIssue(issue) {
    if (issue.id) structure?.focusBlock(issue.id);
    const scope = issue.id ? currentForm.querySelector('[data-block-id="' + CSS.escape(issue.id) + '"]') : currentForm;
    const target = scope?.querySelector('[data-field="' + issue.field + '"]') || scope?.querySelector('[name="' + issue.field + '"]');
    target?.focus();
    target?.setAttribute('aria-invalid','true');
    target?.addEventListener('input', () => target.removeAttribute('aria-invalid'), {once:true});
  }
  return {edit,preview,previewRequestForms,showIssue,settle,
    showBlock(id) {
      const dialog = currentForm?.querySelector('dialog.page-block-dialog[open]');
      if (dialog) {
        const area = dialog.querySelector('.page-block-fields');
        if (area) dialog.parentElement.append(area);
        dialog.close();
      }
      structure?.show(id);
    },
    focusBlock(id) { structure?.focusBlock(id); },
    composition(form) {
      currentForm = form; uploadState = new Map();
      structure = buildStructure();
      return structure.section;
    },
    imageUrl(path, block) { return coverSources(path, uploads.get(block.id)?.url)[0]; },
    dispose() { disposed = true; settle(); },
    uploadIssue() { return [...uploads.values()].find(job => job.state !== 'uploadedPhoto')?.state; }};
}
