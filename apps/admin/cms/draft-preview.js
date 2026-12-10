import { button, element as el } from '../dom.js';
import { withActionIcon } from '../action-icon.js';
import { createBookPreview } from './book-preview.js';
import { fieldName, withDocumentDefaults } from './cms-fields.js';
import { createPageEditor } from './pages.js';
import { offerPreview, templatePreview } from './template-preview.js';

export function openDraftPreview({root, record, records, t, language, handleError, title}) {
  const kind = record.layout || record.kind;
  const draft = withDocumentDefaults(record.kind,structuredClone(record.draft));
  const snapshot = {...record,draft};
  let lang = language(), device = 'iphone';
  const name = key => fieldName(key,language());
  const editor = kind === 'offer' ? null : createPageEditor({
    row:() => snapshot, t, language, contentLanguage:() => lang, handleError,
    templateKind:kind === 'page' ? undefined : kind
  });

  const dialog = el('dialog',undefined,'edition-preview-dialog');
  const header = el('header',undefined,'section-head');
  const it = language() === 'it';
  const heading = el('h2',(it ? 'Anteprima della bozza' : 'Draft preview') + ' · ' + title);
  heading.id = 'edition-preview-heading';
  dialog.setAttribute('aria-labelledby',heading.id);
  const controls = el('div',undefined,'actions');
  const languages = el('div',undefined,'languages');
  languages.setAttribute('role','group');
  languages.setAttribute('aria-label',t('editLanguage'));
  const close = button(it ? 'Chiudi' : 'Close',() => dialog.close());
  close.dataset.action = 'close';
  for (const locale of ['en','it']) {
    const control = button(locale === 'en' ? 'English' : 'Italiano',() => {
      if (lang === locale) return;
      lang = locale;
      render();
    },'quiet');
    control.lang = locale;
    control.dataset.copyLang = locale;
    languages.append(control);
  }
  controls.append(languages,withActionIcon(close,'close'));
  header.append(heading,controls);
  const content = el('div');
  dialog.append(header,content);

  function renderContent() {
    const options = {kind,draft,lang,records,name,editor,device,chooseDevice(value) { device = value; }};
    if (kind === 'page') return editor.preview();
    if (kind === 'book') {
      const hasRetreat = records.some(row => row.kind === 'offer' && row.item_key === 'earth-to-heart' && row.published);
      return createBookPreview({...options,hasRetreat,
        imageUrl:editor.imageUrl,previewRequestForms:editor.previewRequestForms}).root;
    }
    return kind === 'offer' ? offerPreview(draft,lang,t) : templatePreview(options);
  }

  function render() {
    for (const control of languages.children) control.setAttribute('aria-pressed',String(control.lang === lang));
    try { content.replaceChildren(renderContent()); }
    catch {
      const notice = el('p',t('draftPreviewUnavailable'));
      notice.setAttribute('role','alert');
      content.replaceChildren(notice);
    }
  }

  const rowKey = record.kind + '/' + record.item_key + (kind === 'journal' ? '#journal' : '');
  dialog.addEventListener('close',() => {
    editor?.dispose();
    dialog.remove();
    root.querySelector('[data-key="' + CSS.escape(rowKey) + '"] [data-action="preview"]')?.focus({preventScroll:true});
  },{once:true});
  render();
  root.parentElement.append(dialog);
  dialog.showModal();
  return dialog;
}
