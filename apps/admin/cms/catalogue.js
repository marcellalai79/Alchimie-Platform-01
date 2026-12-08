import { publicMedia, rpc, uploadPhoto } from '../api.js';
import { byId, element } from '../dom.js';
import { withActionIcon } from '../action-icon.js';
import { richField } from '../rich-editor.js';
import { createMediaChooser } from '../media-library.js';
import { createCatalogueIntro } from './catalogue-intro.js';

export function createCatalogEditor({ t, language, dateText, canEdit, showEditor, loadPage, feedback, handleError, lock }) {
  const form = byId('place');
  const photoField = byId('photo-file');
  const formatted = new Map();
  const imageField = form.elements.image_url;
  const kindField = form.elements.entry_kind;
  const libraryMount = byId('place-image-library');
  let editing = null;
  let pickerLocale;
  let dirty = false;
  let pendingPhoto = null;
  const intro = createCatalogueIntro({t, canEdit, showEditor, loadPage, feedback, handleError, lock});

  function photoFeedback(key = '') {
    const node = byId('photo-feedback');
    if (key) node.dataset.text = key;
    else delete node.dataset.text;
    node.textContent = key ? t(key) : '';
    byId('retry-photo').hidden = !pendingPhoto || key !== 'photoUploadFailed';
  }

  function clearPhoto() {
    pendingPhoto = null;
    photoField.value = '';
    photoFeedback();
  }

  function catalogueRow(row) {
    const article = element('article', undefined, 'record place-record');
    const copy = element('div');
    copy.append(element('h2', row.name));
    const subtitle = [t(row.entry_kind === 'example' ? 'catalogueExampleKind' : 'cataloguePlaceKind'), t(row.status),
      row['location_' + language()], t('updated') + ' ' + dateText(row.updated_at)];
    copy.append(element('p', subtitle.filter(Boolean).join(' · '), 'meta'));
    const edit = withActionIcon(element('button', t('edit'), 'secondary brand-button brand-button--secondary'), 'edit');
    edit.type = 'button';
    edit.setAttribute('aria-label', t('edit') + ' · ' + row.name);
    edit.addEventListener('click', () => openEditor(row));
    article.append(copy, edit);
    return article;
  }

  function createTranslationFields() {
    for (const [suffix, language] of [['en', 'english'], ['it', 'italian']]) {
      const group = element('fieldset', undefined, 'copy-group');
      const legend = element('legend');
      legend.dataset.text = language;
      group.append(legend);
      for (const [name, key] of [['location', 'location'], ['description', 'description'], ['detail', 'catalogueDetail'], ['founder_note', 'founderNote']]) {
        if (name !== 'location') {
          const field = richField({ name:name + '_' + suffix, label:t(key), lang:suffix, t,
            maxLength:name === 'detail' ? 16000 : 4000, embedMedia:name === 'detail',
            onInput() { dirty = true; } });
          if (name === 'founder_note') field.root.dataset.placeOnly = '';
          formatted.set(field.storage, { field, key });
          group.append(field.root);
          continue;
        }
        const label = element('label');
        const span = element('span');
        span.dataset.text = key;
        const field = document.createElement('input');
        field.name = name + '_' + suffix;
        field.lang = suffix;
        field.maxLength = 200;
        label.append(span, field);
        group.append(label);
      }
      byId('translations').append(group);
    }
  }

  function syncRequirements() {
    const published = form.elements.status.value === 'published';
    const example = kindField.value === 'example';
    for (const node of form.querySelectorAll('[data-place-only]')) node.hidden = example;
    for (const node of form.querySelectorAll('[data-example-only]')) node.hidden = !example;
    kindField.disabled = Boolean(editing?.revision);
    for (const field of form.querySelectorAll('.copy-group [name], [name="affiliate_url"], [name="partner_agreement"]')) {
      if (field.form !== form) continue;
      field.disabled = example && Boolean(field.closest('[data-place-only]'));
      field.required = published && !field.disabled && !field.name.startsWith('detail_');
    }
    imageField.required = example && published;
    for (const { field, key } of formatted.values()) field.refresh(t(key));
  }

  function openEditor(row) {
    if (!canEdit()) return;
    editing = row || { id: crypto.randomUUID(), revision: 0, status: 'draft' };
    form.reset();
    clearPhoto();
    dirty = false;
    pickerLocale = null;
    for (const field of form.querySelectorAll('[name]')) {
      if (field.form !== form) continue;
      field.setCustomValidity('');
      if (field.type === 'checkbox') field.checked = Boolean(editing[field.name]);
      else field.value = editing[field.name] ?? (field === kindField ? 'place' : '');
    }
    syncRequirements();
    showEditor();
    byId('edit-title').focus();
  }

  function canLeave() {
    return intro.canLeave() && (!dirty || window.confirm(t('confirmDiscard')));
  }

  function closeEditor(ask = true) {
    if (ask && !canLeave()) return false;
    intro.reset();
    editing = null;
    dirty = false;
    form.reset();
    clearPhoto();
    for (const { field, key } of formatted.values()) field.refresh(t(key));
    return true;
  }

  async function sendPhoto() {
    const selection = pendingPhoto;
    const place = editing;
    if (!selection || !canEdit() || !editing) return;
    lock(true);
    photoFeedback('uploadingPhoto');
    try {
      const url = await uploadPhoto(selection.file, selection.id, selection.retried);
      if (pendingPhoto !== selection) return;
      form.elements.image_url.value = url;
      form.elements.image_url.setCustomValidity('');
      dirty = true;
      clearPhoto();
      photoFeedback('uploadedPhoto');
    } catch (error) {
      if (pendingPhoto !== selection) return;
      if (error.message === 'photoSize' || error.message === 'photoType') {
        clearPhoto();
        photoFeedback(error.message);
      } else {
        selection.retried = true;
        photoFeedback('photoUploadFailed');
      }
    } finally {
      if (editing === place) lock(false);
    }
  }

  photoField.addEventListener('change', () => {
    const file = photoField.files[0];
    if (!file) return clearPhoto();
    pendingPhoto = { file, id: crypto.randomUUID(), retried: false };
    void sendPhoto();
  });
  byId('retry-photo').addEventListener('click', sendPhoto);
  form.elements.image_url.addEventListener('input', clearPhoto);

  function checkHostedPhoto(address) {
    return new Promise(resolve => {
      const photo = new Image();
      const finish = result => {
        clearTimeout(timer);
        photo.onload = photo.onerror = null;
        resolve(result);
      };
      const timer = setTimeout(() => finish(false), 12000);
      photo.onload = () => finish(true);
      photo.onerror = () => finish(false);
      photo.referrerPolicy = 'no-referrer';
      const url = new URL(address);
      url.searchParams.set('check', Date.now());
      photo.src = url.href;
    });
  }

  form.addEventListener('input', () => { dirty = true; });
  function updatePublicationFields() {
    syncRequirements();
    for (const field of form.querySelectorAll('input, textarea')) field.setCustomValidity('');
  }
  form.elements.status.addEventListener('change', updatePublicationFields);
  kindField.addEventListener('change', updatePublicationFields);

  function validatePlace() {
    for (const field of form.querySelectorAll('input[name], textarea')) {
      if (field.form !== form || field.disabled) continue;
      if (formatted.has(field)) {
        const entry = formatted.get(field);
        entry.field.refresh(t(entry.key));
        continue;
      }
      field.setCustomValidity('');
      if (field.type === 'checkbox') continue;
      field.value = field.value.trim();
      if (field.type === 'url' && field.value) {
        try {
          const url = new URL(field.value);
          if (url.protocol !== 'https:' || !url.host || url.username || url.password) throw new Error();
        } catch {
          field.setCustomValidity(t('invalidUrl'));
        }
      }
    }
    return form.reportValidity();
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!canEdit() || !editing || !validatePlace()) return;
    if (pendingPhoto) {
      photoFeedback('photoUploadFailed');
      byId('retry-photo').focus();
      return;
    }
    const item = Object.fromEntries(new FormData(form));
    item.entry_kind = kindField.value;
    item.partner_agreement = item.entry_kind === 'place' && form.elements.partner_agreement.checked;
    lock(true);
    feedback('saving');
    try {
      const image = item.image_url ? new URL(item.image_url).href : '';
      if (item.status === 'published' && image.startsWith(publicMedia) &&
          (editing.status !== 'published' || editing.image_url !== item.image_url) && !await checkHostedPhoto(image)) {
        photoFeedback('photoUnavailable');
        feedback();
        lock(false);
        form.elements.image_url.focus();
        return;
      }
      await rpc('admin_save_catalogue_item', { item_id: editing.id, expected_revision: editing.revision, item });
    } catch (error) {
      handleError(error, 'invalidItem');
      lock(false);
      return;
    }
    closeEditor(false);
    lock(false);
    byId('page-title').focus();
    await loadPage('saved', { firstPage: true });
  });

  byId('delete').addEventListener('click', async () => {
    if (!canEdit() || !editing?.revision || !window.confirm(t('confirmDelete', { name: editing.name }))) return;
    lock(true);
    try {
      await rpc('admin_delete_catalogue_item', { item_id: editing.id, expected_revision: editing.revision });
    } catch (error) {
      handleError(error);
      lock(false);
      return;
    }
    closeEditor(false);
    lock(false);
    byId('page-title').focus();
    await loadPage('deleted');
  });

  byId('create').addEventListener('click', () => openEditor());
  byId('cancel').addEventListener('click', async () => {
    if (!closeEditor()) return;
    await loadPage();
    byId('create').focus();
  });

  function render(busy) {
    intro.render(busy);
    byId('editor').hidden = !editing;
    byId('edit-title').textContent = t(editing?.revision ? 'editPlace' : 'create');
    byId('delete').hidden = !editing?.revision;
    for (const id of ['delete', 'save', 'cancel', 'edit-fields']) byId(id).disabled = busy;
    for (const { field, key } of formatted.values()) field.refresh(t(key), busy);
    if (editing && pickerLocale !== language()) {
      pickerLocale = language();
      const chooser = createMediaChooser({ t, language, type:'image', label:t('mediaLibrary'), choose(item) {
        if (!canEdit() || !editing || byId('edit-fields').disabled) return;
        imageField.value = item.url;
        imageField.setCustomValidity('');
        imageField.dispatchEvent(new Event('input',{ bubbles:true }));
        imageField.focus();
      } });
      libraryMount.replaceChildren(chooser);
    }
    libraryMount.inert = busy;
  }

  createTranslationFields();
  return {
    catalogueRow, close: closeEditor, canLeave, render,
    get isOpen() { return Boolean(editing) || intro.isOpen; }
  };
}
