import { element as el } from '../dom.js';
import { withActionIcon } from '../action-icon.js';
import { publicMedia, uploadPhoto } from '../api.js';
import { richField, publicPreviewLinks } from '../rich-editor.js';
import { plainText, safeRichHref } from '../rich-text.mjs';
import { renderPageContent, safePageImage } from '../page-blocks.mjs';
import { createMediaLibrary } from '../media-library.js';
import { createPreviewViewport, previewDeviceButton, previewDevices } from '../preview-devices.js';
import { templateSections, templateBlocks, templateBlockKey } from '../template-sections.mjs';
import { coverSources, fieldName, slug } from './cms-fields.js';

const types = { text:'pageText', image:'pageImage', 'image-text':'pageImageText', quote:'pageQuote', button:'pageButton' };
const fields = { text:['body'], image:['alt','caption'], 'image-text':['alt','caption','body'], quote:['body','attribution'], button:['label','href'] };
const labels = { body:'pageText', alt:'pageAlt', caption:'pageCaption', attribution:'pageAttribution', label:'pageLinkLabel', href:'pageLinkUrl' };
const max = { title:200, description:500, slug:80, body:20000, href:2048, alt:300, caption:300, label:300, attribution:300 };
const locales = ['en','it'];
const limit = 50;
const actionIcons = { insert:'add', remove:'trash', archive:'trash', draft:'save', unpublish:'withdraw', retryPhoto:'refresh', discardPhoto:'close' };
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

export function createPageEditor({ row, t, language, contentLanguage, markDirty, save, handleError, templateKind, nativeFields, onStructure, onUploads }) {
  const active = new Set();
  const uploads = new Map();
  const removed = [];
  let template = 'simple', templateEditable = !row().revision;
  let autoAddress = !row().draft.slug, device = 'iphone', disposed = false;
  let currentForm, structure, controls, uploadState;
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

  function photos(block, lang) {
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
    const libraryBox = el('details', undefined, 'page-library');
    libraryBox.append(el('summary', t('mediaLibrary')));
    const library = createMediaLibrary({ t, language:() => lang, editorialOnly:true, choose(item) {
      const selected = safePageImage(new URL(item.url, publicMedia).pathname);
      if (!selected) return;
      dropUpload(block.id);
      file.value = '';
      block.image = selected;
      if (!block[lang].alt && item.alt) {
        block[lang].alt = item.alt.slice(0, max.alt);
        group.closest('[data-block-id]').querySelector('[name=alt]').value = block[lang].alt;
      }
      touch(); refresh(); updateButtons();
      libraryBox.open = false;
      libraryBox.firstChild.focus();
    }});
    libraryBox.append(library.root);
    libraryBox.addEventListener('toggle', () => library.activate(libraryBox.open));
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
    const blockName = block => block.type === 'section' ? native.find(item => item.id === block.id)[language()] : t(types[block.type]);
    const lang = contentLanguage();
    const section = el('section', undefined, 'page-composition');
    const heading = el('h2', t('pageBlocks'));
    const list = el('div', undefined, 'page-block-list');
    const entries = new Map();
    let dragging;
    const announce = el('p', '', 'hint');
    announce.setAttribute('role','status');
    const undo = actionButton(t('pageUndo'), 'undo', () => {
      if (!removed.length || blocks.length >= limit) return;
      const {block,index} = removed.pop();
      if (blocks.some(existing => existing.id === block.id)) { sync(); return; }
      blocks.splice(Math.min(index, blocks.length), 0, block);
      refreshStructure(block.id);
      announce.textContent = '';
    });
    undo.hidden = !removed.length;
    const palette = el('div', undefined, 'page-insert');
    const type = choice('addType', Object.entries(types).map(([id,key]) => [id,t(key)]), 'text');
    let before = null;
    const add = actionButton(t('pageAdd'), 'add', () => {
      if (blocks.length >= limit) { announce.textContent = t('pageLimit'); return; }
      const block = type.value.startsWith('section:') ? {type:'section', id:type.value.slice(8)} : makeBlock(type.value);
      const index = before ? blocks.findIndex(item => item.id === before) : -1;
      blocks.splice(index < 0 ? blocks.length : index, 0, block);
      active.add(block.id);
      before = null;
      refreshStructure(block.id);
    }, 'secondary brand-button brand-button--secondary');
    palette.append(field(t('pageBlockType'), type), add);
    function showPalette(node, nextId) {
      before = nextId || null;
      node.after(palette);
      type.focus();
    }

    function buildEntry(block) {
      const entry = el('div', undefined, 'page-entry');
      entry.dataset.blockId = block.id;
      entry.dataset.blockType = block.type;
      const detail = el('details', undefined, 'page-block-details');
      detail.open = active.has(block.id);
      const summary = el('summary');
      const name = el('strong');
      const excerpt = el('span', '', 'meta');
      summary.append(name, excerpt);
      const area = el('div', undefined, 'page-block-fields');
      const actions = el('div', undefined, 'actions page-block-actions');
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
        dragging.target = hovered !== entry && list.contains(hovered) ? hovered : null;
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
          const to = blocks.findIndex(item => item.id === target.dataset.blockId);
          if (to >= 0) move(to - index());
        }
      };
      for (const event of ['pointerup','pointercancel','lostpointercapture']) handle.addEventListener(event, finishDrag);
      function move(by) {
        const start = index(), destination = start + by;
        if (destination < 0 || destination >= blocks.length) return;
        blocks.splice(start, 1);
        blocks.splice(destination, 0, block);
        refreshStructure(block.id);
        announce.textContent = t('pagePosition', { type:blockName(block), position:destination + 1, total:blocks.length });
      }
      const duplicate = actionButton(t('pageDuplicate'), 'duplicate', () => {
        if (blocks.length >= limit) { announce.textContent = t('pageLimit'); return; }
        const copy = structuredClone(block);
        copy.id = crypto.randomUUID();
        blocks.splice(index() + 1, 0, copy);
        active.add(copy.id);
        refreshStructure(copy.id);
      });
      const remove = actionButton(t('pageRemove'), 'remove', () => {
        const i = index();
        blocks.splice(i, 1);
        removed.push({block,index:i});
        active.delete(block.id);
        dropUpload(block.id);
        refreshStructure(blocks[Math.min(i,blocks.length - 1)]?.id);
        announce.textContent = t('pageBlockRemoved');
        undo.focus();
      });
      actions.append(up, down);
      if (block.type !== 'section') actions.append(duplicate);
      if (!native.some(item => item.id === block.id && item.required)) actions.append(remove);
      function updateExcerpt() {
        const copy = block[lang] || {};
        excerpt.textContent = plainText(copy.body || copy.alt || copy.label || '').trim().split(/\s+/).slice(0,10).join(' ');
      }
      function mount() {
        if (area.childNodes.length) return;
        area.append(actions);
        if (block.type === 'section') {
          area.append(...nativeFields(native.find(section => section.id === block.id)));
          return;
        }
        if (hasImage(block.type)) area.append(photos(block, lang));
        for (const key of fields[block.type]) {
          const label = t(labels[key]);
          if (key === 'body') {
            const rich = richField({ name:key, label, lang, value:block[lang][key], maxLength:max.body, t,
              onInput(value) { block[lang][key] = value; touch(); updateExcerpt(); updateButtons(); } });
            area.append(rich.root);
          } else area.append(editField(block[lang], key, label, lang, updateExcerpt));
        }
      }
      detail.addEventListener('toggle', () => {
        if (!entry.isConnected) return;
        if (detail.open) { active.add(block.id); mount(); } else active.delete(block.id);
      });
      if (detail.open) mount();
      detail.append(summary, area);
      const insert = actionButton(t('pageInsert'), 'insert', () => showPalette(entry, blocks[index() + 1]?.id));
      entry.append(handle, detail, insert);
      updateExcerpt();
      return {entry, detail, name, summary, up, down, mount};
    }
    function sync() {
      let cursor = list.firstElementChild;
      for (const block of blocks) {
        let view = entries.get(block.id);
        if (!view) { view = buildEntry(block); entries.set(block.id, view); }
        if (view.entry !== cursor) list.insertBefore(view.entry, cursor);
        cursor = view.entry.nextElementSibling;
      }
      for (const [id,view] of entries) if (!blocks.some(block => block.id === id)) {
        view.entry.remove(); entries.delete(id); uploadState.delete(id);
      }
      blocks.forEach((block, i) => {
        const view = entries.get(block.id);
        view.name.textContent = (i + 1) + '. ' + blockName(block);
        view.up.disabled = i === 0;
        view.down.disabled = i === blocks.length - 1;
      });
      for (const option of type.querySelectorAll('[data-native]')) option.remove();
      for (const section of native.filter(section => !blocks.some(block => block.id === section.id))) {
        const option = el('option',section[language()]);
        option.value = 'section:' + section.id; option.dataset.native = ''; type.append(option);
      }
      undo.hidden = !removed.length;
      undo.disabled = blocks.length >= limit;
      add.disabled = blocks.length >= limit;
    }
    function refreshStructure(focusId) {
      if (templateKind) doc()[templateBlockKey(templateKind)] = blocks;
      touch();
      onStructure?.();
      before = null;
      section.append(palette);
      sync(); updateButtons();
      (entries.get(focusId)?.summary || type).focus();
    }
    const beforeFirst = actionButton(t('pageInsert'), 'insert', () => showPalette(beforeFirst, blocks[0]?.id));
    const status = el('div', undefined, 'page-block-status'); status.append(announce, undo);
    section.append(heading, beforeFirst, list, status, palette);
    sync();
    return {section, show(id) {
      const view = entries.get(id);
      if (!view) return;
      active.add(id); view.detail.open = true; view.mount();
    }};
  }

  function edit() {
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
    const settings = el('div', undefined, 'page-settings');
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
    });
    settings.append(controls.template, title, editField(page[lang], 'description', t('pageDescription'), lang), address);
    const menu = el('input'); menu.type = 'checkbox'; menu.name = 'showInMenu'; menu.checked = page.showInMenu === true;
    menu.addEventListener('change', () => { page.showInMenu = menu.checked; markDirty(); });
    const menuLabel = el('label', undefined, 'check'); menuLabel.append(menu, el('span', t('pageShowInMenu')));
    settings.append(menuLabel);
    structure = buildStructure();
    const actions = el('div', undefined, 'editor-actions');
    const options = [['draft','saveDraft'],['publish','publishCms']];
    if (row().published) options.push(['unpublish','unpublishCms']);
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
    canvas.innerHTML = renderPageContent(doc(), lang, { imageUrl:(path, block) => coverSources(path, uploads.get(block.id)?.url)[0] });
    const byId = new Map(doc().blocks.map(block => [block.id,block]));
    for (const img of canvas.querySelectorAll('img')) {
      const block = byId.get(img.closest('[data-block-id]').dataset.blockId);
      const [,fallback] = coverSources(block.image, uploads.get(block.id)?.url);
      if (fallback) img.addEventListener('error', () => { img.src = fallback; }, {once:true});
    }
    publicPreviewLinks(canvas);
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
    if (issue.id) structure?.show(issue.id);
    const scope = issue.id ? currentForm.querySelector('[data-block-id="' + CSS.escape(issue.id) + '"]') : currentForm;
    const target = scope?.querySelector('[data-field="' + issue.field + '"]') || scope?.querySelector('[name="' + issue.field + '"]');
    target?.focus();
    target?.setAttribute('aria-invalid','true');
    target?.addEventListener('input', () => target.removeAttribute('aria-invalid'), {once:true});
  }
  function preparePublication(document) {
    for (const block of (templateKind ? templateBlocks(document, templateKind) : document.blocks)) if (block.type === 'button') {
      for (const lang of locales) block[lang].href = safeRichHref(block[lang].href);
    }
  }
  return {edit,preview,showIssue,preparePublication,settle,
    composition(form) {
      currentForm = form; uploadState = new Map();
      structure = buildStructure();
      return structure.section;
    },
    imageUrl(path, block) { return coverSources(path, uploads.get(block.id)?.url)[0]; },
    dispose() { disposed = true; settle(); },
    uploadIssue() { return [...uploads.values()].find(job => job.state !== 'uploadedPhoto')?.state; }};
}
