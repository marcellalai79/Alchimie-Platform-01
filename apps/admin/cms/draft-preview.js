import { button, element as el } from '../dom.js';
import { withActionIcon } from '../action-icon.js';
import { templateBlocks } from '../template-sections.mjs';
import { blockIdentity } from './block-identity.js';
import { createBookPreview } from './book-preview.js';
import { fieldName, withDocumentDefaults } from './cms-fields.js';
import { createPageEditor } from './pages.js';
import { offerPreview, templatePreview } from './template-preview.js';

export function openDraftPreview({root, record, records, t, language, handleError, title, blockId, trigger, contentLang, sourceEditor, localImageUrl}) {
  const kind = record.layout || record.kind;
  const draft = withDocumentDefaults(record.kind,structuredClone(record.draft));
  const snapshot = {...record,draft};
  let lang = contentLang || language(), device = 'iphone';
  const name = key => fieldName(key,language());
  const editor = sourceEditor || (kind === 'offer' ? null : createPageEditor({
    row:() => snapshot, t, language, contentLanguage:() => lang, handleError,
    templateKind:kind === 'page' ? undefined : kind
  }));
  const block = blockId && (kind === 'page' ? draft.blocks : templateBlocks(draft,kind)).find(item => item.id === blockId);

  const dialog = el('dialog',undefined,'edition-preview-dialog');
  const header = el('header',undefined,'section-head');
  const it = language() === 'it';
  const heading = el('h2',(it ? 'Anteprima della bozza' : 'Draft preview') + ' · ' + title);
  heading.id = blockId ? 'block-preview-heading' : 'edition-preview-heading';
  dialog.setAttribute('aria-labelledby',heading.id);
  const controls = el('div',undefined,'actions');
  const languages = el('div',undefined,'languages');
  languages.setAttribute('role','group');
  languages.setAttribute('aria-label',t('editLanguage'));
  const close = button(it ? 'Chiudi' : 'Close',() => dialog.close());
  close.dataset.action = 'close';
  if (blockId) {
    dialog.dataset.blockId = blockId;
    close.autofocus = true;
  }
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
  const identity = el('div');
  identity.append(heading);
  const context = el('p',undefined,'hint');
  if (blockId) identity.append(context);
  header.append(identity,controls);
  const content = el('div');
  dialog.append(header,content);

  function renderContent() {
    const options = {kind,draft,lang,records,name,editor,device,blockId,localImageUrl,
      previewLabel:blockId ? t('blockPreview') : name('bookPreview'),chooseDevice(value) { device = value; }};
    if (kind === 'page' && !blockId) return editor.preview();
    if (kind === 'book') {
      return createBookPreview({...options,
        imageUrl:editor.imageUrl,localUrl:() => localImageUrl?.('image'),previewRequestForms:editor.previewRequestForms}).root;
    }
    return kind === 'offer' ? offerPreview(draft,lang,t) : templatePreview(options);
  }

  function render() {
    for (const control of languages.children) control.setAttribute('aria-pressed',String(control.lang === lang));
    try {
      if (blockId) {
        heading.textContent = t('blockPreview');
        if (!block) throw new Error('Unknown block');
        const {type,label} = blockIdentity(block,kind,draft,lang,t);
        heading.append(' · ',el('span',label));
        heading.lastElementChild.lang = lang;
        context.textContent = [title,label !== type && type].filter(Boolean).join(' · ');
      }
      const view = renderContent();
      const screen = blockId && view.querySelector('.book-screen');
      if (screen && !screen.textContent.trim() && !screen.querySelector('img[src],[data-preview-module]')) {
        let reason = 'blockPreviewEmpty';
        if (block.type === 'section' && kind === 'book' && blockId === 'retreat' && !screen.querySelector('.book-actions')) reason = 'blockPreviewRetreatUnavailable';
        if (block.type === 'section' && kind === 'home' && blockId === 'offers' && !screen.querySelector('article')) reason = 'blockPreviewOffersUnavailable';
        const notice = el('p',t(reason),'hint');
        notice.setAttribute('role','status');
        content.replaceChildren(notice);
      } else content.replaceChildren(view);
    }
    catch {
      const notice = el('p',t(blockId ? 'blockPreviewUnavailable' : 'draftPreviewUnavailable'));
      notice.setAttribute('role','alert');
      content.replaceChildren(notice);
    }
  }

  const rowKey = record.kind + '/' + record.item_key + (kind === 'journal' ? '#journal' : '');
  dialog.addEventListener('close',() => {
    if (!sourceEditor) editor?.dispose();
    dialog.remove();
    const opener = trigger || root.querySelector('[data-key="' + CSS.escape(rowKey) + '"] [data-action="preview"]');
    if (opener?.isConnected) opener.focus({preventScroll:true});
  },{once:true});
  render();
  root.parentElement.append(dialog);
  dialog.showModal();
  return dialog;
}
