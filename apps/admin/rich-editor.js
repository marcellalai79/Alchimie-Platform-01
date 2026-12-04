import { element as el } from './dom.js';
import { plainText, richBlocks, richHtml, safeMediaUrl, serializeRichText } from './rich-text.mjs';

const formatting = [
  ['bold', 'richBold', 'B'], ['italic', 'richItalic', 'I'],
  ['insertUnorderedList', 'richBullets', '•'], ['insertOrderedList', 'richNumbers', '1.']
];

export function formattedCopy(value, className = '', media = false) {
  const node = el('div', undefined, 'rich-copy ' + className);
  node.innerHTML = richHtml(value || '', { media });
  return node;
}

// Native editing uses P, DIV, BR and LI differently across browsers. Only
// text, the two marks, flat list items and our own media widgets are serialized.
function editorBlocks(root, mediaBlocks) {
  const out = [];
  let runs = [];
  function flush(type, empty = false) {
    if (runs.length || empty) out.push({ type, runs });
    runs = [];
  }
  function text(value, marks) {
    if (!value) return;
    const last = runs.at(-1);
    if (last && !!last.bold === !!marks.bold && !!last.italic === !!marks.italic) last.text += value;
    else runs.push({ text: value, ...marks });
  }
  function visit(parent, type, marks = {}) {
    for (const child of parent.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) { text(child.textContent, marks); continue; }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = child.tagName;
      if (child.hasAttribute('data-rich-caret') && !child.textContent) continue;
      if (mediaBlocks.has(child)) {
        flush(type);
        out.push(mediaBlocks.get(child));
      } else if (tag === 'UL' || tag === 'OL') {
        flush(type);
        visit(child, tag.toLowerCase(), marks);
        flush(tag.toLowerCase());
      } else if (['P','DIV','LI'].includes(tag)) {
        flush(type);
        const before = out.length;
        const nextType = tag === 'LI' && type !== 'p' ? type : 'p';
        visit(child, nextType, marks);
        flush(nextType, before === out.length);
      } else if (tag === 'BR') {
        if (child.nextSibling) text('\n', marks);
      } else if (!['SCRIPT','STYLE','TEMPLATE'].includes(tag)) {
        const next = { ...marks };
        if (tag === 'B' || tag === 'STRONG' || /^(bold|[6-9]00)$/.test(child.style.fontWeight)) next.bold = true;
        if (tag === 'I' || tag === 'EM' || child.style.fontStyle === 'italic') next.italic = true;
        // Some browsers remove a mark on part of a run with a nested normal span.
        if (/^(normal|[1-5]00)$/.test(child.style.fontWeight)) delete next.bold;
        if (child.style.fontStyle === 'normal') delete next.italic;
        visit(child, type, next);
      }
    }
  }
  visit(root, 'p');
  flush('p');
  return out;
}

export function richField({ name, label, value = '', lang, t, maxLength, required = false, onInput, mediaControls }) {
  const root = el('div', undefined, 'rich-field');
  const caption = el('span', label, 'rich-label');
  caption.id = 'rich-' + crypto.randomUUID();
  const toolbar = el('div', undefined, 'rich-toolbar');
  toolbar.setAttribute('role', 'group');
  const editor = el('div', undefined, 'rich-editable rich-copy');
  editor.contentEditable = 'true';
  editor.dataset.field = name;
  editor.setAttribute('role', 'textbox');
  editor.setAttribute('aria-multiline', 'true');
  editor.setAttribute('aria-labelledby', caption.id);
  if (lang) editor.lang = lang;
  const storage = el('textarea');
  storage.hidden = true;
  storage.name = name;
  storage.required = required;
  const error = el('span', '', 'rich-error');
  error.id = caption.id + '-error';
  error.setAttribute('aria-live', 'polite');
  editor.setAttribute('aria-describedby', error.id);
  root.append(caption, toolbar, editor, storage, error);
  const widgets = new WeakMap();
  let bookmark = null, rendered, disabled = false, dirtyError = false;
  const buttons = [];

  function syncValidity(report = false) {
    const plain = plainText(storage.value);
    const message = storage.required && !plain.trim() ? t('required') :
      maxLength && Array.from(storage.value).length > maxLength ? t('richLength', { count: maxLength }) : '';
    storage.setCustomValidity(message);
    editor.setAttribute('aria-required', String(storage.required));
    if (!message) dirtyError = false;
    if (report || dirtyError) {
      error.textContent = message;
      editor.setAttribute('aria-invalid', String(Boolean(message)));
    } else {
      error.textContent = '';
      editor.removeAttribute('aria-invalid');
    }
    return !message;
  }
  storage.addEventListener('invalid', event => {
    event.preventDefault();
    dirtyError = true;
    syncValidity(true);
    editor.focus();
  });
  function toolbarState() {
    const selection = document.getSelection();
    if (!selection?.rangeCount || !editor.contains(selection.anchorNode) || !editor.contains(selection.focusNode)) return;
    bookmark = selection.getRangeAt(0).cloneRange();
    for (const [command, btn] of buttons) btn.setAttribute('aria-pressed', String(document.queryCommandState(command)));
  }
  function sync() {
    rendered = serializeRichText(editorBlocks(editor, widgets));
    storage.value = rendered;
    syncValidity();
    onInput?.(rendered);
    toolbarState();
  }
  editor.addEventListener('input', sync);
  for (const event of ['focus','keyup','mouseup','touchend']) editor.addEventListener(event, toolbarState);
  function pastePlain(event) {
    event.preventDefault();
    if (disabled) return;
    const transfer = event.clipboardData || event.dataTransfer;
    const value = transfer?.getData('text/plain');
    if (value) document.execCommand('insertText', false, value);
  }
  editor.addEventListener('paste', pastePlain);
  editor.addEventListener('drop', pastePlain);
  for (const [command, title, symbol] of formatting) {
    const button = el('button', symbol, 'rich-tool');
    button.type = 'button';
    button.dataset.command = command;
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', () => {
      if (disabled) return;
      const saved = bookmark;
      const selection = document.getSelection();
      editor.focus();
      if (saved && editor.contains(saved.commonAncestorContainer)) {
        selection.removeAllRanges();
        selection.addRange(saved);
      }
      document.execCommand(command, false);
      toolbarState();
    });
    buttons.push([command, button, title]);
    toolbar.append(button);
  }
  function appendMedia(block) {
    const widget = el('figure', undefined, 'rich-media');
    widget.contentEditable = 'false';
    widgets.set(widget, block);
    if (block.type === 'image') {
      const img = el('img');
      img.alt = block.caption;
      img.referrerPolicy = 'no-referrer';
      img.src = block.url;
      widget.append(img);
    }
    const description = el('figcaption', block.caption);
    const remove = el('button', t('richRemoveMedia'), 'quiet');
    remove.type = 'button';
    remove.setAttribute('aria-label', t('richRemoveMediaNamed', { name: block.caption }));
    remove.addEventListener('click', () => {
      if (disabled) return;
      widget.remove();
      sync();
      editor.focus();
    });
    widget.append(description, remove);
    editor.append(widget);
  }
  function appendValue(value) {
    let list;
    for (const block of richBlocks(value)) {
      if (['image','video','audio'].includes(block.type)) {
        list = null;
        if (mediaControls && safeMediaUrl(block.url)) appendMedia(block);
        else editor.append(el('p', block.caption));
        continue;
      }
      const isList = block.type === 'ol' || block.type === 'ul';
      const line = el(isList ? 'li' : 'p');
      if (isList) {
        if (list?.localName !== block.type) { list = el(block.type); editor.append(list); }
        list.append(line);
      } else { list = null; editor.append(line); }
      for (const run of block.runs) {
        let part = document.createTextNode(run.text);
        for (const [mark, tag] of [['italic', 'em'], ['bold', 'strong']]) {
          if (run[mark]) { const wrap = el(tag); wrap.append(part); part = wrap; }
        }
        line.append(part);
      }
      if (!line.textContent) line.append(el('br'));
    }
  }
  function addCaretAfterMedia() {
    if (!widgets.has(editor.lastElementChild)) return;
    const tail = el('p');
    tail.dataset.richCaret = '';
    tail.append(el('br'));
    editor.append(tail);
  }
  if (mediaControls) root.append(mediaControls({
    t, disabled: () => disabled || !root.isConnected || root.closest('[inert]') !== null,
    insert(block) {
      const url = safeMediaUrl(block.url);
      if (!url || !block.caption?.trim() || !['image','video','audio'].includes(block.type) || disabled || !root.isConnected) return false;
      appendMedia({ type:block.type, url, caption:block.caption.trim() });
      addCaretAfterMedia();
      sync();
      editor.focus();
    }
  }));
  function refresh(text, locked = false) {
    caption.textContent = text;
    toolbar.setAttribute('aria-label', t('richFormatting', { field:text }));
    for (const [, btn, key] of buttons) {
      btn.title = t(key);
      btn.setAttribute('aria-label', btn.title);
      btn.disabled = locked;
    }
    disabled = locked;
    editor.contentEditable = String(!locked);
    if (rendered !== storage.value) {
      rendered = storage.value;
      editor.replaceChildren();
      appendValue(storage.value);
      addCaretAfterMedia();
      bookmark = null;
      dirtyError = false;
    }
    syncValidity();
  }
  storage.value = value;
  refresh(label);
  function append(value) {
    if (disabled || !root.isConnected || !plainText(value).trim()) return;
    if (!plainText(storage.value).trim()) editor.replaceChildren();
    appendValue(value);
    addCaretAfterMedia();
    sync();
    editor.focus();
  }
  return { root, storage, editor, refresh, append };
}
