import { publicMedia } from './api.js';
import { element as el } from './dom.js';
import { createMediaChooser } from './media-library.js';
import { normaliseAlignmentRange, selectedTextBlocks } from './text-selection.js';
import { plainText, richBlocks, richHtml, safeMediaUrl, safeRichHref, serializeRichText } from './rich-text.mjs';

const formatting = [
  ['bold', 'richBold'], ['italic', 'richItalic'], ['underline', 'richUnderline'],
  ['justifyLeft', 'richAlignLeft'], ['justifyCenter', 'richAlignCenter'], ['justifyRight', 'richAlignRight'],
  ['insertUnorderedList', 'richBullets'], ['insertOrderedList', 'richNumbers']
];
const blockStyles = { p:'richParagraph', h2:'richHeading', h3:'richSubheading', blockquote:'richQuote' };
const alignmentCommands = { justifyLeft:'left', justifyCenter:'center', justifyRight:'right' };

function blockAlignment(node) {
  for (const align of ['center','right','left']) {
    if (node.classList.contains('rich-align-' + align)) return align;
  }
  return node.style.textAlign || node.getAttribute('align');
}

// Monochrome toolbar icons inherit the active and disabled colours of the button.
const paths = {
  undo:'M3 9h10a5 5 0 0 1 0 10h-3 M7 5 3 9l4 4',
  redo:'M21 9H11a5 5 0 0 0 0 10h3 M17 5l4 4-4 4',
  createLink:'m10 14 4-4 M8 16l-1 1a3.5 3.5 0 0 1-5-5l4-4a3.5 3.5 0 0 1 5 0 M16 8l1-1a3.5 3.5 0 0 1 5 5l-4 4a3.5 3.5 0 0 1-5 0',
  removeFormat:'m4 15 9-10a2 2 0 0 1 3 0l4 4a2 2 0 0 1 0 3l-7 8H8z M8 11l8 7 M12 20h9',
  insertUnorderedList:'M4 5h.2 M4 12h.2 M4 19h.2 M9 5h12 M9 12h12 M9 19h12',
  insertOrderedList:'M2 5l2-1v5 M2 9h4 M2 14q4-3 4 0c0 2-4 4-4 5h4 M10 6h11 M10 17h11',
  justifyLeft:'M3 5h18 M3 10h12 M3 15h18 M3 20h12',
  justifyCenter:'M3 5h18 M6 10h12 M3 15h18 M6 20h12',
  justifyRight:'M3 5h18 M9 10h12 M3 15h18 M9 20h12',
  more:'M4 12h.4 M12 12h.4 M20 12h.4'
};

function toolIcon(command) {
  if (!paths[command]) {
    const mark = el('span', {bold:'B', italic:'I', underline:'U'}[command], 'rich-mark');
    mark.setAttribute('aria-hidden', 'true');
    return mark;
  }
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', paths[command]);
  svg.append(path);
  return svg;
}

// Relative editorial links belong to the public site. Keep the open draft in its tab.
export function publicPreviewLinks(container) {
  for (const link of container.querySelectorAll('a[href]')) {
    link.href = new URL(link.getAttribute('href'), publicMedia).href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
}

export function formattedCopy(value, className = '', media = false) {
  const node = el('div', undefined, 'rich-copy ' + className);
  node.innerHTML = richHtml(value || '', { media });
  publicPreviewLinks(node);
  return node;
}

// Native editing uses P, DIV, BR and LI differently across browsers. Only
// the supported editorial blocks, inline marks, links and our media widgets are serialized.
function editorBlocks(root, mediaBlocks) {
  const out = [];
  let runs = [];
  function flush(type, align, empty = false) {
    if (runs.length || empty) out.push(align === 'center' || align === 'right' ? { type, runs, align } : { type, runs });
    runs = [];
  }
  function text(value, marks) {
    if (!value) return;
    const last = runs.at(-1);
    if (last && !!last.bold === !!marks.bold && !!last.italic === !!marks.italic && !!last.underline === !!marks.underline && last.href === marks.href) last.text += value;
    else runs.push({ text: value, ...marks });
  }
  function visit(parent, type, marks, align) {
    for (const child of parent.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) { text(child.textContent, marks); continue; }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = child.tagName;
      if (child.hasAttribute('data-rich-caret') && !child.textContent) continue;
      if (mediaBlocks.has(child)) {
        flush(type, align);
        out.push(mediaBlocks.get(child));
      } else if (tag === 'UL' || tag === 'OL') {
        flush(type, align);
        const listAlign = blockAlignment(child) || align;
        visit(child, tag.toLowerCase(), marks, listAlign);
        flush(tag.toLowerCase(), listAlign);
      } else if (['P','DIV','LI','H2','H3','BLOCKQUOTE'].includes(tag)) {
        flush(type, align);
        const before = out.length;
        const nextType = ['H2','H3','BLOCKQUOTE'].includes(tag) ? tag.toLowerCase() : type;
        const blockAlign = blockAlignment(child) || align;
        visit(child, nextType, marks, blockAlign);
        flush(nextType, blockAlign, before === out.length);
      } else if (tag === 'BR') {
        if (child.nextSibling) text('\n', marks);
      } else if (!['SCRIPT','STYLE','TEMPLATE'].includes(tag)) {
        const next = { ...marks };
        if (tag === 'A') {
          const href = safeRichHref(child.getAttribute('href'));
          if (href) next.href = href;
        }
        if (tag === 'B' || tag === 'STRONG' || /^(bold|[6-9]00)$/.test(child.style.fontWeight)) next.bold = true;
        if (tag === 'I' || tag === 'EM' || child.style.fontStyle === 'italic') next.italic = true;
        if (tag === 'U' || /\bunderline\b/.test(child.style.textDecorationLine)) next.underline = true;
        // Some browsers remove a mark on part of a run with a nested normal span.
        if (/^(normal|[1-5]00)$/.test(child.style.fontWeight)) delete next.bold;
        if (child.style.fontStyle === 'normal') delete next.italic;
        if (child.style.textDecorationLine === 'none') delete next.underline;
        visit(child, type, next, align);
      }
    }
  }
  visit(root, 'p', {}, 'left');
  flush('p', 'left');
  return out;
}

export function richField({ name, label, value = '', lang, t, maxLength, required = false, onInput, mediaControls, embedMedia = Boolean(mediaControls) }) {
  const root = el('div', undefined, 'rich-field');
  const caption = el('span', label, 'rich-label');
  caption.id = 'rich-' + crypto.randomUUID();
  const toolbar = el('div', undefined, 'rich-toolbar');
  toolbar.setAttribute('role', 'toolbar');
  toolbar.setAttribute('aria-keyshortcuts', 'Alt+F10');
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
  let bookmark = null, beforeEdit = null, rendered, canonical, editingCommand = false, disabled = false, dirtyError = false;
  const undo = [], redo = [];
  const tools = new Map();
  const toolGroups = {};
  for (const id of ['style','marks','overflow','lists','alignment','links','history']) {
    const group = el('div', undefined, 'rich-tools');
    group.dataset.group = id;
    group.id = caption.id + '-' + id;
    if (['lists','alignment','links','history'].includes(id)) group.dataset.secondary = '';
    toolbar.append(group);
    toolGroups[id] = group;
  }
  const isLocked = () => disabled || !editor.isContentEditable || !!root.closest('fieldset:disabled, [inert]');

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
  function remember() {
    const selection = document.getSelection();
    if (selection?.rangeCount && editor.contains(selection.anchorNode) && editor.contains(selection.focusNode)) {
      bookmark = selection.getRangeAt(0).cloneRange();
    }
  }

  function restore(range = bookmark) {
    if (!range || !editor.contains(range.commonAncestorContainer)) {
      range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
    }
    editor.focus({ preventScroll:true });
    const selection = document.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    return range;
  }

  // Capture positions inside this field. Live Ranges cannot survive an undo redraw.
  function selectionPath() {
    remember();
    if (!bookmark || !editor.contains(bookmark.commonAncestorContainer)) return null;
    function point(node, offset) {
      const path = [];
      while (node !== editor) {
        path.unshift(Array.prototype.indexOf.call(node.parentNode.childNodes, node));
        node = node.parentNode;
      }
      return { path, offset };
    }
    return [point(bookmark.startContainer, bookmark.startOffset), point(bookmark.endContainer, bookmark.endOffset)];
  }
  function restorePath(points) {
    if (!points) { restore(); return; }
    const range = document.createRange();
    for (const [i, { path, offset }] of points.entries()) {
      const node = path.reduce((parent, index) => parent?.childNodes[index], editor);
      if (!node) { restore(); return; }
      const limit = node.nodeType === Node.TEXT_NODE ? node.length : node.childNodes.length;
      if (i === 0) range.setStart(node, Math.min(offset, limit));
      else range.setEnd(node, Math.min(offset, limit));
    }
    restore(range);
  }

  function toolbarState() {
    remember();
    const selection = document.getSelection();
    if (!bookmark || !editor.contains(selection?.anchorNode) || !editor.contains(selection.focusNode)) return;
    const alignment = new Set(selectedTextBlocks(editor, bookmark).map(block => {
      for (let node = block; node !== editor; node = node.parentElement) {
        const own = blockAlignment(node);
        if (own) return own;
      }
      return 'left';
    }));
    for (const [command] of formatting) {
      const align = alignmentCommands[command];
      const active = align ? alignment.has(align) : document.queryCommandState(command);
      tools.get(command).setAttribute('aria-pressed', align && active && alignment.size > 1 ? 'mixed' : String(active));
    }
    const block = String(document.queryCommandValue('formatBlock')).toLowerCase();
    format.value = Object.hasOwn(blockStyles, block) ? block : 'p';
  }

  function historyState() {
    undoButton.disabled = disabled || !undo.length;
    redoButton.disabled = disabled || !redo.length;
    if (![...tools.values()].some(tool => tool.tabIndex === 0 && !tool.disabled)) activateTool(format);
  }

  function sync() {
    const next = serializeRichText(editorBlocks(editor, widgets));
    if (next !== canonical) {
      undo.push({ value: rendered, selection: beforeEdit });
      if (undo.length > 50) undo.shift();
      redo.length = 0;
      storage.value = rendered = canonical = next;
      onInput?.(next);
      historyState();
    }
    beforeEdit = null;
    syncValidity();
    toolbarState();
  }
  editor.addEventListener('input', () => { if (!editingCommand) sync(); });
  for (const event of ['focusout','keyup','pointerup','touchend']) editor.addEventListener(event, toolbarState);
  editor.addEventListener('click', event => { if (event.target.closest('a')) event.preventDefault(); });
  function pastePlain(event) {
    event.preventDefault();
    if (isLocked()) return;
    const value = (event.clipboardData || event.dataTransfer)?.getData('text/plain');
    if (value) {
      document.execCommand('insertText', false, value);
      sync();
    }
  }
  editor.addEventListener('paste', pastePlain);
  editor.addEventListener('drop', pastePlain);

  function activateTool(control) {
    for (const item of tools.values()) item.tabIndex = item === control ? 0 : -1;
  }
  function register(control, command, group) {
    control.dataset.command = command;
    control.tabIndex = tools.size ? -1 : 0;
    control.addEventListener('pointerdown', event => {
      remember();
      if (control.tagName === 'BUTTON' && event.pointerType === 'mouse') event.preventDefault();
    });
    control.addEventListener('focus', () => activateTool(control));
    tools.set(command, control);
    toolGroups[group].append(control);
    return control;
  }
  function makeButton(command, group, action) {
    const control = el('button', undefined, 'rich-tool');
    control.type = 'button';
    control.append(toolIcon(command));
    control.addEventListener('click', () => { if (!isLocked()) action(); });
    return register(control, command, group);
  }
  function editSelection(edit, range = bookmark) {
    if (isLocked()) return;
    const selected = restore(range);
    beforeEdit = selectionPath();
    editingCommand = true;
    try { edit(selected); }
    finally {
      editingCommand = false;
      // Some engines emit several input events for one edit, others emit none.
      sync();
    }
  }
  function run(command) {
    const align = alignmentCommands[command];
    if (!align) { editSelection(() => document.execCommand(command, false)); return; }
    editSelection(range => {
      // Native justify commands use inline styles that the admin CSP blocks.
      for (const block of selectedTextBlocks(editor, normaliseAlignmentRange(editor, range))) {
        block.style.removeProperty('text-align');
        block.removeAttribute('align');
        for (const value of ['left','center','right']) block.classList.toggle('rich-align-' + value, value === align);
      }
    });
  }
  const format = register(el('select', undefined, 'rich-style'), 'formatBlock', 'style');
  for (const value of Object.keys(blockStyles)) {
    const option = el('option');
    option.value = value;
    format.append(option);
  }
  format.addEventListener('change', () => {
    const value = format.value;
    editSelection(() => {
      for (const command of ['insertUnorderedList','insertOrderedList']) {
        if (document.queryCommandState(command)) document.execCommand(command, false);
      }
      document.execCommand('formatBlock', false, value);
    });
  });
  for (const [command] of formatting) {
    const group = command.startsWith('justify') ? 'alignment' : command.startsWith('insert') ? 'lists' : 'marks';
    makeButton(command, group, () => run(command)).setAttribute('aria-pressed','false');
  }
  const more = makeButton('more', 'overflow', () => {
    const expanded = toolbar.dataset.expanded !== 'true';
    toolbar.dataset.expanded = String(expanded);
    more.setAttribute('aria-expanded', String(expanded));
    more.focus({ preventScroll:true });
  });
  more.setAttribute('aria-expanded','false');
  more.setAttribute('aria-controls', [...toolbar.querySelectorAll('[data-secondary]')].map(group => group.id).join(' '));

  const linkEntry = el('div', undefined, 'rich-link-entry');
  linkEntry.hidden = true;
  const textLabel = el('label'), urlLabel = el('label');
  const textCaption = el('span'), urlCaption = el('span');
  const linkText = el('input'), linkUrl = el('input');
  linkText.dataset.linkText = linkUrl.dataset.linkUrl = '';
  linkUrl.inputMode = 'url';
  linkUrl.maxLength = 2048;
  textLabel.append(textCaption, linkText);
  urlLabel.append(urlCaption, linkUrl);
  const linkError = el('p', '', 'rich-error');
  linkError.setAttribute('role','status');
  const linkActions = el('div', undefined, 'actions');
  let linkRange, anchor;
  function closeLink() {
    linkEntry.hidden = true;
    linkError.textContent = '';
    linkUrl.removeAttribute('aria-invalid');
    linkText.removeAttribute('aria-invalid');
    anchor = linkRange = null;
  }
  function anchorAt(node) {
    return (node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement)?.closest('a');
  }
  function selectedAnchor(range) {
    const link = anchorAt(range.startContainer);
    return link && editor.contains(link) && link === anchorAt(range.endContainer) ? link : null;
  }
  function openLink() {
    linkRange = restore().cloneRange();
    anchor = selectedAnchor(linkRange);
    if (anchor) linkRange.selectNodeContents(anchor);
    linkText.value = linkRange.toString();
    linkUrl.value = anchor?.getAttribute('href') || '';
    removeLink.hidden = !anchor && !linkRange.cloneContents().querySelector('a');
    linkEntry.hidden = false;
    linkTool.setAttribute('aria-expanded','true');
    (linkText.value ? linkUrl : linkText).focus();
  }
  function finishLink() {
    closeLink();
    linkTool.setAttribute('aria-expanded','false');
  }
  function applyLink() {
    if (isLocked() || !linkRange) return;
    const href = safeRichHref(linkUrl.value.trim());
    if (!linkText.value.trim() || !href) {
      linkError.textContent = t('richLinkInvalid');
      const invalid = linkText.value.trim() ? linkUrl : linkText;
      invalid.setAttribute('aria-invalid','true');
      invalid.focus();
      return;
    }
    writeLink(linkRange, href, linkText.value, anchor);
    finishLink();
  }
  function writeLink(range, href, text, existing) {
    editSelection(selected => {
      if (existing) {
        existing.setAttribute('href', href);
        if (existing.textContent !== text) existing.textContent = text;
        selected.selectNodeContents(existing);
      } else if (!selected.collapsed && selected.toString() === text) {
        document.execCommand('createLink', false, href);
      } else {
        const link = el('a', text);
        link.setAttribute('href', href);
        document.execCommand('insertHTML', false, link.outerHTML);
      }
    }, range);
  }
  function unlink() {
    if (isLocked() || !linkRange) return;
    editSelection(() => document.execCommand('unlink', false), linkRange);
    finishLink();
  }
  function cancelLink() {
    if (!isLocked()) restore(linkRange);
    finishLink();
  }
  function linkButton(action, attribute) {
    const button = el('button', undefined, 'secondary brand-button brand-button--secondary');
    button.type = 'button';
    button.setAttribute(attribute, '');
    button.addEventListener('click', action);
    linkActions.append(button);
    return button;
  }
  const apply = linkButton(applyLink, 'data-link-apply');
  const removeLink = linkButton(unlink, 'data-link-remove');
  const cancel = linkButton(cancelLink, 'data-link-cancel');
  linkEntry.id = caption.id + '-link';
  linkEntry.append(textLabel, urlLabel, linkActions, linkError);
  toolbar.after(linkEntry);
  linkEntry.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); cancelLink(); }
    else if (event.key === 'Enter' && event.target instanceof HTMLInputElement) { event.preventDefault(); applyLink(); }
  });
  const linkTool = makeButton('createLink', 'links', () => { if (linkEntry.hidden) openLink(); else cancelLink(); });
  linkTool.setAttribute('aria-controls', linkEntry.id);
  linkTool.setAttribute('aria-expanded','false');
  makeButton('removeFormat', 'links', () => run('removeFormat'));

  function stepHistory(from, to) {
    if (isLocked() || !from.length) return;
    to.push({ value: rendered, selection: selectionPath() });
    const previous = from.pop();
    storage.value = previous.value;
    finishLink();
    draw();
    restorePath(previous.selection);
    onInput?.(rendered);
    historyState();
    syncValidity();
    toolbarState();
  }
  const undoButton = makeButton('undo', 'history', () => stepHistory(undo, redo));
  const redoButton = makeButton('redo', 'history', () => stepHistory(redo, undo));
  for (const [command, keys] of Object.entries({
    bold:'Control+B Meta+B', italic:'Control+I Meta+I', underline:'Control+U Meta+U', createLink:'Control+K Meta+K',
    undo:'Control+Z Meta+Z', redo:'Control+Shift+Z Meta+Shift+Z Control+Y'
  })) tools.get(command).setAttribute('aria-keyshortcuts', keys);
  toolbar.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); restore(); return; }
    if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    const choices = [...toolbar.querySelectorAll('[data-command]')].filter(control => !control.disabled && control.getClientRects().length);
    if (!choices.length) return;
    event.preventDefault();
    const index = choices.indexOf(event.target);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? choices.length - 1 :
      (index + (event.key === 'ArrowLeft' ? -1 : 1) + choices.length) % choices.length;
    choices[next].focus();
  });
  toolbar.addEventListener('focusout', event => {
    if (!toolbar.contains(event.relatedTarget)) activateTool(format);
  });
  editor.addEventListener('keydown', event => {
    if (isLocked() || event.isComposing) return;
    if (event.altKey && event.key === 'F10') { event.preventDefault(); remember(); format.focus(); return; }
    if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    if (!['b','i','u','z','y','k'].includes(key) || event.shiftKey && key !== 'z') return;
    remember();
    event.preventDefault();
    if (key === 'k') openLink();
    else if (['b','i','u'].includes(key)) run({b:'bold', i:'italic', u:'underline'}[key]);
    else if (key === 'y' || event.shiftKey) stepHistory(redo, undo);
    else stepHistory(undo, redo);
  });
  editor.addEventListener('beforeinput', event => {
    if (event.inputType !== 'historyUndo' && event.inputType !== 'historyRedo') {
      if (!editingCommand) beforeEdit = selectionPath();
      return;
    }
    event.preventDefault();
    if (event.inputType === 'historyUndo') stepHistory(undo, redo);
    else stepHistory(redo, undo);
  });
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
    } else {
      const player = el(block.type);
      player.controls = true;
      player.preload = 'none';
      if (block.type === 'video') player.playsInline = true;
      player.setAttribute('aria-label',block.caption);
      player.src = block.url;
      widget.append(player);
    }
    const description = el('figcaption', block.caption);
    const remove = el('button', t('richRemoveMedia'), 'quiet');
    remove.type = 'button';
    remove.setAttribute('aria-label', t('richRemoveMediaNamed', { name: block.caption }));
    remove.addEventListener('click', () => {
      if (isLocked()) return;
      widget.remove();
      sync();
      editor.focus();
    });
    widget.append(description, remove);
    editor.append(widget);
    return widget;
  }
  function appendValue(value) {
    let list;
    for (const block of richBlocks(value)) {
      if (['image','video','audio'].includes(block.type)) {
        list = null;
        if (embedMedia && safeMediaUrl(block.url)) appendMedia(block);
        else {
          const caption = el('p', block.caption);
          caption.contentEditable = 'false';
          widgets.set(caption, block);
          editor.append(caption);
        }
        continue;
      }
      const isList = block.type === 'ol' || block.type === 'ul';
      const line = el(isList ? 'li' : block.type);
      if (block.align) line.classList.add('rich-align-' + block.align);
      if (isList) {
        if (list?.localName !== block.type) { list = el(block.type); editor.append(list); }
        list.append(line);
      } else { list = null; editor.append(line); }
      let anchor;
      for (const run of block.runs) {
        let part = document.createTextNode(run.text);
        for (const [mark, tag] of [['underline','u'], ['italic','em'], ['bold','strong']]) {
          if (run[mark]) { const wrap = el(tag); wrap.append(part); part = wrap; }
        }
        if (run.href) {
          if (!anchor || anchor.getAttribute('href') !== run.href) {
            anchor = el('a');
            anchor.setAttribute('href', run.href);
            line.append(anchor);
          }
          anchor.append(part);
        } else {
          anchor = null;
          line.append(part);
        }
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
  function insertAsset(block) {
    const url = safeMediaUrl(block.url);
    if (!url || !block.caption?.trim() || !['image','video','audio','document'].includes(block.type) || isLocked() || !root.isConnected) return false;
    const range = restore(linkRange || bookmark).cloneRange();
    if (!embedMedia || block.type === 'document') {
      const existing = selectedAnchor(range);
      if (existing) range.selectNodeContents(existing);
      const text = (linkRange && linkText.value.trim() ? linkText.value : range.toString()) || block.caption;
      writeLink(range, url, text.trim() ? text : block.caption.trim(), existing);
    } else {
      // Split the current paragraph or list at the caret. Moving whole sibling
      // nodes preserves their media widgets and the original text formatting.
      editSelection(selected => {
        const tail = selected.cloneRange();
        tail.collapse(false);
        // At an element boundary, move whole nodes (including existing embeds)
        // instead of splitting off an empty paragraph or cloning a widget.
        while (tail.startContainer !== editor) {
          const node = tail.startContainer;
          const length = node.nodeType === Node.TEXT_NODE ? node.length : node.childNodes.length;
          if (tail.startOffset === 0) tail.setStartBefore(node);
          else if (tail.startOffset === length) tail.setStartAfter(node);
          else break;
          tail.collapse(true);
        }
        tail.setEnd(editor, editor.childNodes.length);
        const remainder = tail.extractContents();
        if (!storage.value) { editor.replaceChildren(); remainder.replaceChildren(); }
        const widget = appendMedia({ type:block.type, url, caption:block.caption.trim() });
        editor.append(remainder);
        addCaretAfterMedia();
        selected.setStartAfter(widget);
        selected.collapse(true);
        restore(selected);
      }, range);
    }
    finishLink();
    return true;
  }
  let picker, pickerLocale;
  if (mediaControls) root.append(mediaControls({ t, disabled: () => isLocked() || !root.isConnected, insert:insertAsset }));
  function refreshPicker(locked) {
    if (mediaControls) return;
    const locale = document.documentElement.lang;
    if (!picker || pickerLocale !== locale) {
      const contentLanguage = () => editor.lang || document.documentElement.lang;
      const next = createMediaChooser({ t, language:contentLanguage,
        label:t(embedMedia ? 'richMediaInsert' : 'richMediaLink'), choose(item) {
          const copy = item[contentLanguage()];
          const description = embedMedia && item.media_type === 'image' && copy?.alt;
          insertAsset({ type:item.media_type, url:item.url, caption:description || copy?.title || copy?.alt || item.name });
        } });
      next.addEventListener('pointerdown', remember, true);
      next.addEventListener('keydown', event => {
        if (event.key === 'Escape' && next.open) {
          event.preventDefault();
          next.open = false;
          if (!isLocked()) restore();
        }
      });
      if (picker) picker.replaceWith(next); else root.append(next);
      picker = next;
      pickerLocale = locale;
    }
    picker.inert = locked;
    if (locked) picker.open = false;
  }
  function draw() {
    rendered = storage.value;
    editor.replaceChildren();
    appendValue(rendered);
    addCaretAfterMedia();
    canonical = serializeRichText(editorBlocks(editor, widgets));
    bookmark = null;
    beforeEdit = null;
  }
  function refresh(text, locked = false) {
    caption.textContent = text;
    toolbar.setAttribute('aria-label', t('richFormatting', { field:text }));
    for (const [command, key] of [...formatting, ['more','richMore'], ['createLink','richLink'], ['undo','richUndo'],
      ['redo','richRedo'], ['removeFormat','richClearMarks']]) {
      const button = tools.get(command);
      button.title = t(key);
      button.setAttribute('aria-label', button.title);
      button.disabled = locked;
    }
    format.disabled = locked;
    format.setAttribute('aria-label', t('richStyle'));
    for (const option of format.options) option.textContent = t(blockStyles[option.value]);
    textCaption.textContent = t('richLinkText');
    urlCaption.textContent = t('richLinkUrl');
    apply.textContent = t('richApplyLink');
    removeLink.textContent = t('richUnlink');
    cancel.textContent = t('richCancel');
    linkEntry.inert = locked;
    disabled = locked;
    editor.contentEditable = String(!locked);
    refreshPicker(locked);
    if (rendered !== storage.value) {
      draw();
      finishLink();
      if (picker) picker.open = false;
      undo.length = redo.length = 0;
      dirtyError = false;
    }
    historyState();
    syncValidity();
  }
  storage.value = value;
  refresh(label);
  function append(value) {
    if (isLocked() || !root.isConnected || !plainText(value).trim()) return;
    if (!plainText(storage.value).trim()) editor.replaceChildren();
    appendValue(value);
    addCaretAfterMedia();
    sync();
    editor.focus();
  }
  return { root, storage, editor, refresh, append };
}
