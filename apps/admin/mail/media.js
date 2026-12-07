import { element as el } from '../dom.js';
import { uploadPhoto } from '../api.js';
import { safeMediaUrl } from '../rich-text.mjs';
import { createMediaChooser } from '../media-library.js';
import { editorText as tr } from './editor-i18n.js';

function field(title, control) {
  const label = el('label');
  label.append(el('span', title), control);
  return label;
}

function options(items) {
  const control = el('select');
  for (const [value, text] of items) {
    const option = el('option', text);
    option.value = value;
    control.append(option);
  }
  return control;
}

export function mediaControls({ t, insert, disabled, language: contentLanguage }) {
  const panel = el('details', undefined, 'mail-media');
  panel.append(el('summary', t('insertMedia')));
  const fields = el('fieldset');
  fields.append(el('legend', t('insertMedia'), 'sr'));
  const type = options(['image','video','audio','document'].map(id => [id, id === 'document' ? tr(id) : t('media_' + id)]));
  type.dataset.fieldHelp = 'media-type';
  const source = options([['library', t('media')], ['file', t('mediaUploadPhoto')], ['url', t('mediaWebAddress')]]);
  source.dataset.fieldHelp = 'media-source';
  const sourceField = field(t('mediaSource'), source);
  const address = el('input');
  address.dataset.fieldHelp = 'media-url';
  address.type = 'text';
  address.inputMode = 'url';
  address.autocomplete = 'off';
  address.spellcheck = false;
  address.maxLength = 2048;
  const urlField = field(t('mediaHttpsUrl'), address);
  const photo = el('input');
  photo.dataset.fieldHelp = 'media-file';
  photo.type = 'file';
  photo.accept = 'image/jpeg,image/png,image/webp';
  const uploadField = field(t('mediaPhotoFile'), photo);
  uploadField.append(el('span', t('mediaPublicPhoto'), 'hint'));
  const caption = el('input');
  caption.dataset.fieldHelp = 'media-caption';
  caption.maxLength = 300;
  const captionField = field(t('mediaImageDescription'), caption);
  let suggestedAlt = '';
  const language = contentLanguage || (() => panel.closest('.rich-field')?.querySelector('[contenteditable][lang]')?.lang || document.documentElement.lang);
  const gallery = el('div');
  const selection = el('span', '', 'meta');
  let picker, selected, galleryLanguage, galleryType;
  const add = el('button', t('placeInMessage'), 'secondary brand-button brand-button--secondary');
  add.type = 'button';
  const status = el('p', undefined, 'hint');
  status.setAttribute('role','status');
  let uploadId, retried = false;
  const fromFile = () => type.value === 'image' && source.value === 'file';
  const fromLibrary = () => source.value === 'library';
  function refresh() {
    const fileOption = source.querySelector('[value="file"]');
    fileOption.disabled = fileOption.hidden = type.value !== 'image';
    if (fileOption.disabled && source.value === 'file') source.value = 'library';
    uploadField.hidden = !fromFile();
    urlField.hidden = fromFile() || fromLibrary();
    gallery.hidden = !fromLibrary();
    if (panel.open && fromLibrary() && (language() !== galleryLanguage || type.value !== galleryType || !picker)) {
      clearSelection();
      galleryLanguage = language();
      galleryType = type.value;
      picker = createMediaChooser({t, language, type:galleryType, choose(item) {
        selected = item;
        const copy = item[language()] || {};
        const suggested = ((galleryType === 'image' && copy.alt) || copy.title || item.name).slice(0,caption.maxLength);
        if (!caption.value.trim() || caption.value === suggestedAlt) caption.value = suggested;
        suggestedAlt = suggested;
        selection.textContent = item.name;
        caption.focus();
      }});
      gallery.replaceChildren(picker, selection);
    }
    captionField.firstChild.textContent = t(type.value === 'image' ? 'mediaImageDescription' : 'mediaLinkText');
    status.textContent = '';
  }
  function clearSelection() {
    if (caption.value === suggestedAlt) caption.value = '';
    suggestedAlt = '';
    selected = null;
    selection.textContent = '';
  }
  function changeSource() { clearSelection(); picker = null; refresh(); }
  function checkLanguage() { if (language() !== galleryLanguage) refresh(); }
  panel.addEventListener('toggle', () => {
    const form = panel.closest('form');
    if (panel.open) {
      checkLanguage();
      form?.addEventListener('change', checkLanguage);
    } else form?.removeEventListener('change', checkLanguage);
    refresh();
  });
  type.addEventListener('change', changeSource);
  source.addEventListener('change', changeSource);
  photo.addEventListener('change', () => { uploadId = crypto.randomUUID(); retried = false; });
  add.addEventListener('click', async () => {
    if (disabled() || fields.disabled) return;
    if (fromLibrary() && !selected) {
      status.textContent = t('mediaChooseAsset');
      picker.open = true;
      picker.querySelector('summary').focus();
      return;
    }
    const description = caption.value.trim();
    if (!description) {
      status.textContent = t('mediaCaptionRequired');
      caption.focus();
      return;
    }
    let url = fromLibrary() ? selected.url : safeMediaUrl(address.value.trim());
    if (fromFile() ? !photo.files[0] : !url) {
      status.textContent = t(fromFile() ? 'mediaChooseFile' : 'mediaUrlInvalid');
      (fromFile() ? photo : address).focus();
      return;
    }
    fields.disabled = true;
    const form = panel.closest('form');
    const actions = fromFile() ? [...(form?.querySelectorAll('.editor-actions button:not(:disabled)') || [])] : [];
    const waitForUpload = event => {
      event.preventDefault();
      event.stopImmediatePropagation();
      status.textContent = t('uploadingPhoto');
    };
    try {
      if (fromFile()) {
        form?.addEventListener('submit', waitForUpload, true);
        for (const action of actions) action.disabled = true;
        status.textContent = t('uploadingPhoto');
        uploadId ||= crypto.randomUUID();
        url = await uploadPhoto(photo.files[0], uploadId, retried);
        retried = true;
        if (!panel.isConnected || disabled()) return;
      }
      if (insert({ type: type.value, url, caption: description }) === false) return;
      photo.value = address.value = caption.value = '';
      clearSelection();
      picker = null;
      uploadId = undefined;
      retried = false;
      panel.open = false;
    } catch (error) {
      retried = true;
      status.textContent = t(['photoSize','photoType','expired'].includes(error.message) ? error.message : 'mediaUploadFailed');
    } finally {
      fields.disabled = false;
      form?.removeEventListener('submit', waitForUpload, true);
      if (!disabled()) for (const action of actions) action.disabled = false;
    }
  });
  fields.append(field(t('mediaKind'), type), sourceField, gallery, urlField, uploadField, captionField, add, status);
  panel.append(fields);
  refresh();
  return panel;
}
