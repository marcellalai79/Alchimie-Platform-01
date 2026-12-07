import { rpc } from '../api.js';
import { button, element as el, field, secondary, select } from '../dom.js';
import { withActionIcon } from '../action-icon.js';
import { createMediaChooser } from '../media-library.js';
import { createPreviewViewport, previewDeviceButton, previewDevices } from '../preview-devices.js';
import { fieldName } from './cms-fields.js';
import { createRequestFormPreview } from './request-form-preview.js';

const languages = { en: 'english', it: 'italian' };
const fieldTypes = { text: 'moduleText', textarea: 'moduleTextarea', select: 'moduleSelect', checkbox: 'moduleCheckbox' };
const primary = 'primary brand-button';
const slugPattern = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const makeField = () => ({ id: crypto.randomUUID(), type: 'text', required: false, en: { label: '' }, it: { label: '' } });
const makeOption = () => ({ id: crypto.randomUUID(), en: '', it: '' });
const emptyDocument = () => ({ en: { title: '', description: '' }, it: { title: '', description: '' }, fields: [], courtesy: { en: null, it: null } });

function suggestedKey(document) {
  return (document.en.title || document.it.title).normalize('NFKD').replace(/\p{M}/gu, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 96).replace(/^-|-$/g, '');
}

export function createRequestModules(root, { t, language, feedback, handleError }) {
  let records = [], templates = [], row = null, draft = null, key = '';
  let dirty = false, busy = false, loaded = false, loadFailed = false, epoch = 0;
  let spareOptions = new Map(), preview = null;
  const canLeave = () => !busy && (!dirty || window.confirm(t('confirmDiscard')));
  const control = (label, icon, click, style) => withActionIcon(button(t(label), click, style), icon);
  const titleOf = item => item.draft[language()]?.title || item.draft.en?.title || item.draft.it?.title || item.module_key;

  function reset() {
    epoch++;
    records = templates = [];
    draft = row = null;
    preview = null;
    spareOptions.clear();
    dirty = busy = loaded = loadFailed = false;
    root.inert = false;
    root.removeAttribute('aria-busy');
    root.replaceChildren();
  }

  async function run(work, selector) {
    if (busy) return;
    const generation = epoch;
    const current = () => generation === epoch;
    busy = root.inert = true;
    root.setAttribute('aria-busy', 'true');
    feedback();
    let succeeded = false;
    try {
      await work(current);
      succeeded = true;
    } catch (error) {
      if (!current()) return;
      const message = { '40001': 'moduleConflict', '23505': 'moduleConflict', 'PT409': 'moduleConflict',
        '22023': 'moduleInvalid', '23503': 'moduleInvalid' }[error.code];
      if (message) feedback(message, 'error');
      else handleError(error);
    } finally {
      if (current()) {
        busy = root.inert = false;
        root.removeAttribute('aria-busy');
        render();
        if (succeeded && selector) root.querySelector(selector)?.focus();
      }
    }
  }

  function load() {
    loadFailed = false;
    return run(async current => {
      try {
        const [modules, replies] = await Promise.all([rpc('admin_list_request_modules'), rpc('admin_courtesy_templates')]);
        if (!current()) return;
        if (!Array.isArray(modules) || !Array.isArray(replies)) throw new Error('requestFailed');
        records = modules;
        templates = replies;
        loaded = true;
      } catch (error) {
        if (current()) loadFailed = true;
        throw error;
      }
    });
  }

  function edit(item) {
    row = item || null;
    draft = item ? structuredClone(item.draft) : emptyDocument();
    draft.courtesy ??= { en: null, it: null };
    key = item?.module_key || '';
    spareOptions = new Map();
    dirty = false;
    feedback();
    render();
    root.querySelector('[name="title-' + language() + '"]').focus();
  }

  function list() {
    if (!canLeave()) return;
    draft = row = null;
    dirty = false;
    feedback();
    render();
    root.querySelector('h1').focus();
  }

  function previewButton(item) {
    const show = control('modulePreview','preview',() => {
      preview = {
        definition:item?.draft || draft, fromKey:item?.module_key, lang:language(), views:new Map(),
        device:window.matchMedia('(max-width: 640px)').matches ? 'mobile' : 'desktop'
      };
      render();
      root.querySelector('h1').focus();
    });
    show.dataset.moduleAction = 'preview';
    if (item) show.setAttribute('aria-label',t('modulePreviewNamed',{name:titleOf(item)}));
    return show;
  }

  function closePreview() {
    const from = preview.fromKey;
    preview = null;
    render();
    const context = from ? root.querySelector('[data-module-key="' + CSS.escape(from) + '"]') : root;
    context?.querySelector('[data-module-action="preview"]')?.focus();
  }

  function renderPreview(actions) {
    const back = control(preview.fromKey ? 'moduleBack' : 'resumeEditing','back',closePreview);
    back.dataset.moduleAction = 'close-preview';
    actions.append(back);
    const name = key => fieldName(key,language());
    const panel = el('div',undefined,'module-preview');
    const langs = el('div',undefined,'actions languages');
    langs.setAttribute('role','group');
    langs.setAttribute('aria-label',t('modulePreviewLanguage'));
    const devices = el('div',undefined,'languages book-devices');
    devices.setAttribute('role','group');
    devices.setAttribute('aria-label',t('modulePreviewWidth'));
    const screen = el('div',undefined,'module-preview-screen');
    const viewport = createPreviewViewport(screen,'book-viewport',t('moduleDraftPreview'));
    function showLanguage(code) {
      preview.lang = screen.lang = code;
      if (!preview.views.has(code)) preview.views.set(code,createRequestFormPreview(preview.definition,code));
      screen.replaceChildren(preview.views.get(code));
      for (const choice of langs.children) choice.setAttribute('aria-pressed',String(choice.dataset.previewLang === code));
    }
    for (const [code,key] of Object.entries(languages)) {
      const choice = button(t(key),() => showLanguage(code),'quiet');
      choice.dataset.previewLang = code;
      langs.append(choice);
    }
    function showDevice(id) {
      preview.device = id;
      viewport.setWidth(previewDevices.find(device => device.id === id).width);
      for (const choice of devices.children) choice.setAttribute('aria-pressed',String(choice.dataset.device === id));
    }
    for (const device of previewDevices) devices.append(previewDeviceButton(device,name,showDevice));
    panel.append(langs,devices,viewport);
    root.append(panel);
    showLanguage(preview.lang);
    showDevice(preview.device);
  }

  function save(action) {
    const id = key.trim() || suggestedKey(draft) || 'form-' + crypto.randomUUID();
    if (!slugPattern.test(id) || id.length > 96) {
      const input = root.querySelector('[name="module_key"]');
      input.setCustomValidity(t('idInvalid'));
      input.reportValidity();
      return;
    }
    if (action === 'publish') {
      const form = root.querySelector('form');
      for (const input of form.querySelectorAll('[required]')) {
        input.setCustomValidity(input.value.trim() ? '' : t('required'));
      }
      if (!form.reportValidity()) return;
      const missingFile = draft.media?.findIndex(item => !item.url?.trim());
      if (missingFile >= 0) {
        feedback('moduleMediaMissing', 'error');
        form.querySelector('[name="replace-media-' + missingFile + '"]').focus();
        return;
      }
      const emptySelect = draft.fields.find(item => item.type === 'select' && !item.options?.length);
      if (emptySelect) {
        feedback('moduleNeedOption', 'error');
        form.querySelector('[name="add-option-' + CSS.escape(emptySelect.id) + '"]').focus();
        return;
      }
    }
    if (action === 'unpublish' && !window.confirm(t('moduleConfirmWithdraw'))) return;
    return run(async current => {
      const result = await rpc('admin_save_request_module', {
        module_key: id, expected_revision: row?.revision || 0, document: draft, action
      });
      if (!current()) return;
      if (result?.module_key !== id || !result.draft || !result.revision) throw new Error('requestFailed');
      row = result;
      key = result.module_key;
      draft = structuredClone(result.draft);
      draft.courtesy ??= { en: null, it: null };
      dirty = false;
      records = [...records.filter(item => item.module_key !== id), result];
      feedback({ draft: 'savedDraft', publish: 'modulePublished', unpublish: 'moduleWithdrawn' }[action]);
    }, 'h1');
  }

  function changed(name) {
    dirty = true;
    render();
    root.querySelector('[name="' + CSS.escape(name) + '"]')?.focus();
  }

  function translatedInputs(label, prefix, read, write, max, multiline = false) {
    const pair = el('div', undefined, 'form-pair');
    for (const [lang, languageKey] of Object.entries(languages)) {
      const input = el(multiline ? 'textarea' : 'input');
      input.name = prefix + '-' + lang;
      input.lang = lang;
      input.maxLength = max;
      input.required = !multiline;
      input.value = read(lang) || '';
      input.addEventListener('input', () => {
        write(lang, input.value);
        dirty = true;
        if (prefix === 'title' && !row) root.querySelector('[name="module_key"]').placeholder = suggestedKey(draft);
      });
      pair.append(field(t(label) + ' · ' + t(languageKey), input));
    }
    return pair;
  }

  function entryActions(items, item, name, removeLabel, fieldName, fallback) {
    const actions = el('div', undefined, 'actions');
    const index = items.indexOf(item);
    for (const [label, delta, icon] of [['moduleEarlier', -1, 'up'], ['moduleLater', 1, 'down']]) {
      const move = control(label, icon, () => {
        items.splice(index, 1);
        items.splice(index + delta, 0, item);
        changed(fieldName(item));
      });
      move.disabled = !items[index + delta];
      move.setAttribute('aria-label', t('moduleNamedAction', { action: t(label), name }));
      actions.append(move);
    }
    const remove = control(removeLabel, 'trash', () => {
      items.splice(index, 1);
      const next = items[index] || items[index - 1];
      changed(next ? fieldName(next) : fallback);
    }, secondary + ' danger');
    remove.setAttribute('aria-label', t('moduleNamedAction', { action: t(removeLabel), name }));
    actions.append(remove);
    return actions;
  }

  function fieldEditor(item, index) {
    const section = el('fieldset', undefined, 'module-field');
    const name = t('moduleField', { number: index + 1 });
    section.append(el('legend', name));
    const typeName = field => 'type-' + field.id;
    const type = select(typeName(item), item.type, Object.entries(fieldTypes).map(([id, label]) => [id, t(label)]));
    type.addEventListener('change', () => {
      if (item.type === 'select') {
        spareOptions.set(item.id, item.options);
        delete item.options;
      }
      item.type = type.value;
      if (item.type === 'select') item.options = spareOptions.get(item.id) || [makeOption()];
      changed(type.name);
    });
    const required = el('input');
    required.type = 'checkbox';
    required.name = 'required-' + item.id;
    required.checked = item.required;
    required.addEventListener('change', () => { item.required = required.checked; dirty = true; });
    const requiredLabel = el('label', undefined, 'checkbox');
    requiredLabel.append(required, el('span', t('moduleRequired')));
    section.append(field(t('moduleType'), type),
      translatedInputs('moduleFieldLabel', 'label-' + item.id, lang => item[lang].label,
        (lang, value) => { item[lang].label = value; }, 300), requiredLabel);
    if (item.type === 'select') {
      const addName = 'add-option-' + item.id;
      const options = item.options ||= [];
      const optionPrefix = option => 'option-' + item.id + '-' + option.id;
      const optionName = option => optionPrefix(option) + '-' + language();
      options.forEach((option, i) => {
        const name = t('moduleOption', { number: i + 1 });
        const group = el('fieldset', undefined, 'module-option');
        group.append(el('legend', name), translatedInputs('moduleOptionLabel', optionPrefix(option),
          lang => option[lang], (lang, value) => { option[lang] = value; }, 300),
          entryActions(options, option, name, 'moduleRemoveOption', optionName, addName));
        section.append(group);
      });
      const add = control('moduleAddOption', 'add', () => {
        const option = makeOption();
        options.push(option);
        changed(optionName(option));
      });
      add.name = addName;
      add.disabled = options.length >= 50;
      section.append(add);
    }
    section.append(entryActions(draft.fields, item, name, 'moduleRemoveField', typeName, 'add-field'));
    return section;
  }

  function mediaEditor(form) {
    const items = draft.media || [];
    form.append(el('h2',t('moduleMedia')), el('p',t('moduleMediaHint'),'hint'));
    const labelName = item => 'media-label-' + items.indexOf(item) + '-' + language();
    function picker(index) {
      const replace = index < items.length;
      const chooser = createMediaChooser({ t, language, label:t(replace ? 'moduleMediaReplace' : 'moduleMediaAdd'),
        choose(asset) {
          const item = {kind:asset.media_type,url:asset.url};
          for (const lang of Object.keys(languages)) {
            const copy = asset[lang] || {};
            const label = (asset.media_type === 'image' && copy.alt) || copy.title || asset.name || '';
            item[lang] = {label:label.slice(0,300)};
          }
          items[index] = item;
          draft.media = items;
          changed(labelName(item));
        }
      });
      chooser.querySelector('summary').setAttribute('name',replace ? 'replace-media-' + index : 'add-media');
      return chooser;
    }
    items.forEach((item,index) => {
      const name = t('moduleMediaItem',{number:index + 1});
      const group = el('fieldset',undefined,'module-field module-media');
      group.append(el('legend',name), el('p',item.url || t('moduleMediaMissing'),'meta'), picker(index),
        translatedInputs('moduleMediaLabel','media-label-' + index,lang => item[lang]?.label,
          (lang,value) => { item[lang] = { ...item[lang], label:value }; },300),
        entryActions(items,item,name,'moduleMediaRemove',labelName,'add-media'));
      form.append(group);
    });
    if (items.length < 12) form.append(picker(items.length));
    else form.append(el('p',t('moduleMediaLimit'),'hint'));
  }

  function renderEditor() {
    const form = el('form', undefined, 'module-editor');
    form.noValidate = true;
    form.addEventListener('submit', event => { event.preventDefault(); void save('draft'); });
    const identifier = el('input');
    identifier.name = 'module_key';
    identifier.value = key;
    identifier.maxLength = 96;
    identifier.readOnly = !!row;
    identifier.placeholder = suggestedKey(draft);
    identifier.addEventListener('input', () => {
      identifier.setCustomValidity('');
      key = identifier.value;
      dirty = true;
    });
    const hint = el('p', t('moduleIdentifierHint'), 'hint');
    hint.id = 'module-id-hint';
    identifier.setAttribute('aria-describedby', hint.id);
    form.append(translatedInputs('moduleTitle', 'title', lang => draft[lang].title, (lang, value) => { draft[lang].title = value; }, 200),
      translatedInputs('description', 'description', lang => draft[lang].description, (lang, value) => { draft[lang].description = value; }, 2000, true),
      field(t('moduleIdentifier'), identifier));
    if (!row) form.append(hint);
    else identifier.removeAttribute('aria-describedby');
    form.append(el('h2', t('moduleFields')), el('p', t('moduleBuiltIn'), 'hint'));
    draft.fields.forEach((item, index) => form.append(fieldEditor(item, index)));
    const add = control('moduleAddField', 'add', () => {
      const item = makeField();
      draft.fields.push(item);
      changed('label-' + item.id + '-' + language());
    });
    add.name = 'add-field';
    add.disabled = draft.fields.length >= 50;
    form.append(add);
    mediaEditor(form);
    const replies = el('div', undefined, 'form-pair');
    for (const [lang, label] of Object.entries(languages)) {
      const options = templates.filter(reply => reply.lang === lang).sort((a,b) => a.name.localeCompare(b.name, language()))
        .map(reply => [reply.id, reply.name]);
      const id = draft.courtesy[lang] || '';
      if (id && !options.some(([value]) => value === id)) options.push([id, t('moduleTemplateMissing')]);
      const picker = select('courtesy-' + lang, id, [['', t('moduleNoCourtesy')], ...options]);
      picker.addEventListener('change', () => { draft.courtesy[lang] = picker.value || null; dirty = true; });
      replies.append(field(t('moduleCourtesy') + ' · ' + t(label), picker));
    }
    const link = el('a', t('courtesyPage'));
    link.href = '#courtesy';
    const actions = el('div', undefined, 'editor-actions');
    const saveDraft = withActionIcon(el('button', t('saveDraft'), secondary), 'save');
    saveDraft.type = 'submit';
    actions.append(saveDraft, control('modulePublish', 'publish', () => void save('publish'), primary));
    if (row?.published) actions.append(control('moduleWithdraw', 'withdraw', () => void save('unpublish'), secondary + ' danger'));
    form.append(el('h2', t('moduleCourtesy')), replies, link, actions);
    root.append(form);
  }

  function render() {
    const header = el('div', undefined, 'section-head');
    const heading = el('h1', preview ? t('moduleDraftPreview') : draft ? (row ? titleOf(row) : t('moduleCreate')) : t('requestModules'));
    heading.tabIndex = -1;
    const actions = el('div', undefined, 'actions');
    header.append(heading, actions);
    root.replaceChildren(header);
    if (preview) { renderPreview(actions); return; }
    if (draft) {
      actions.append(control('moduleBack', 'back', list),previewButton());
      renderEditor();
      return;
    }
    const create = control('moduleCreate', 'add', () => edit(), primary);
    create.disabled = !loaded;
    actions.append(control('refresh', 'refresh', load), create);
    root.append(el('p', t('moduleIntro'), 'hint'));
    if (!loaded || !records.length) {
      root.append(el('p', t(loaded ? 'moduleListEmpty' : loadFailed ? 'moduleLoadError' : 'loading'), 'empty'));
      return;
    }
    const recordsList = el('div', undefined, 'records');
    for (const item of [...records].sort((a, b) => titleOf(a).localeCompare(titleOf(b), language()))) {
      const card = el('article', undefined, 'record place-record');
      card.dataset.moduleKey = item.module_key;
      const info = el('div');
      const title = titleOf(item);
      const status = !item.published ? 'draft' : JSON.stringify(item.draft) === JSON.stringify(item.published) ? 'published' : 'changedDraft';
      info.append(el('h2', title), el('p', [item.module_key, t(status)].join(' · '), 'meta'));
      const editButton = control('moduleEdit', 'edit', () => edit(item));
      editButton.setAttribute('aria-label', t('moduleEditNamed', { name: title }));
      const options = el('div',undefined,'actions');
      options.append(editButton,previewButton(item));
      card.append(info,options);
      recordsList.append(card);
    }
    root.append(recordsList);
  }

  return { load, render, reset, canLeave };
}
