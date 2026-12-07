import { element as el } from '../dom.js';
import { emailHtml, emailText, encodeEmailTree, safeEmailHref } from '../email-html.mjs';
import { canonicalMailImage, prepareMailImages } from '../mail-images.mjs';
import { publicMedia, storagePhotoUrl } from '../api.js';
import { editorText as tr } from './editor-i18n.js';
import { createPreviewViewport, previewDevices } from '../preview-devices.js';
import { normaliseAlignmentRange, selectedTextBlocks } from '../text-selection.js';
import { createMediaChooser } from '../media-library.js';
import { createEmailLayout } from './email-layout.js';

const mailTextBlocks = 'p,h1,h2,h3,h4,h5,h6,blockquote,li,div,center,td,th,caption';

function documentTree(parent) {
  let count = 0;
  function nodes(element, depth) {
    if (depth > 80 || count > 12000) throw new RangeError('Email markup is too complex');
    const children = [];
    for (const child of element.childNodes) {
      count++;
      if (child.nodeType === Node.TEXT_NODE) children.push(child.data);
      else if (child.nodeType === Node.ELEMENT_NODE) {
        const attrs = Object.fromEntries([...child.attributes].map(attr => [attr.name, attr.value]));
        if (child.localName === 'img' && attrs.src) attrs.src = canonicalMailImage(attrs.src) || attrs.src;
        children.push([child.localName, attrs, ...nodes(child, depth + 1)]);
      }
    }
    return children;
  }
  return nodes(parent, 0);
}

function importHtml(source, maxLength) {
  if (source.length > Math.max(100000, (maxLength || 20000) * 12)) throw new RangeError('Email HTML is too large');
  // Parse in a separate document with no browsing context or custom elements.
  // Only the canonical tree is converted back into live DOM.
  const detached = document.implementation.createHTMLDocument('');
  detached.documentElement.innerHTML = source;
  let omitted = Boolean(detached.head.querySelector('style, script, link[rel~="stylesheet"]'));
  const children = documentTree(detached.body);
  const attrs = Object.fromEntries([...detached.body.attributes].map(attr => [attr.name, attr.value]));
  const tree = Object.keys(attrs).length ? [['div', attrs, ...children]] : children;
  const stored = encodeEmailTree(tree, { onOmit() { omitted = true; } });
  return { stored, omitted };
}

function applyEmailStyle(target, value) {
  for (const declaration of value.split(';')) {
    const colon = declaration.indexOf(':');
    if (colon > 0) target.style.setProperty(declaration.slice(0, colon).trim(), declaration.slice(colon + 1).trim());
  }
}

function storedMarkup(stored, options) {
  const html = emailHtml(prepareMailImages(stored).body, options);
  const template = document.createElement('template');
  // emailHtml emits canonical tags and escapes angle brackets in text and attributes.
  // Stage its validated styles as data so the HTML parser never applies inline CSS.
  template.innerHTML = html.replace(/<[a-z][^>]*>/g, tag => tag.replace(' style="', ' data-email-style="'));
  for (const node of template.content.querySelectorAll('[data-email-style]')) {
    applyEmailStyle(node, node.getAttribute('data-email-style'));
    node.removeAttribute('data-email-style');
  }
  return template.content;
}

// A just-uploaded object can be visible in Storage before its public website
// copy appears. src remains the delivery URL. srcset is preview-only and is
// discarded by the email format when the user edits the surrounding text.
function previewFromStorage(image) {
  const url = canonicalMailImage(image.getAttribute('src'));
  if (!url?.startsWith(publicMedia)) return;
  image.addEventListener('error', () => {
    try {
      const path = new URL(url).pathname.slice('/media/'.length);
      image.srcset = storagePhotoUrl(decodeURIComponent(path));
    } catch { /* An offline preview can still show the image description. */ }
  }, {once:true});
}

export function mailImageHint(t, stored) {
  const {checkUrls, external} = prepareMailImages(stored);
  const hints = [];
  if (checkUrls.length) hints.push(t('mediaWebsitePublication'));
  if (external) hints.push(t('mediaExternalPhoto'));
  return hints.join(' ');
}

function emailFragment(stored, options) {
  function copy(node) {
    if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.data);
    const target = document.createElement(node.localName);
    for (const attr of node.attributes) {
      if (attr.name !== 'style') {
        target.setAttribute(attr.name, attr.value);
        continue;
      }
      applyEmailStyle(target, attr.value);
    }
    if (target.localName === 'img') previewFromStorage(target);
    for (const child of node.childNodes) target.append(copy(child));
    return target;
  }
  const fragment = document.createDocumentFragment();
  for (const child of storedMarkup(stored, options).childNodes) fragment.append(copy(child));
  return fragment;
}

function stopLink(event) {
  if (event.target.closest('a')) event.preventDefault();
}

export function fillEmailContent(target, stored, options) {
  target.classList.add('email-document');
  target.replaceChildren(emailFragment(stored, options));
  target.addEventListener('click', stopLink);
  target.addEventListener('auxclick', stopLink);
  return target;
}

function button(label, click, className = '') {
  const node = el('button', label, className);
  node.type = 'button';
  node.addEventListener('click', click);
  return node;
}

export function emailField({ name, label, value = '', lang, t, maxLength, required = false, mediaControls, onInput, beforePreview, editorState = {} }) {
  const state = editorState;
  if (state.stored !== value) Object.assign(state, { stored: value, raw: null, issue: '', mode: 'design', undo: [], redo: [] });
  const undoValues = state.undo ||= [], redoValues = state.redo ||= [];
  const root = el('div', undefined, 'rich-field email-field');
  const editing = {editing:true};
  const id = 'email-' + crypto.randomUUID();
  const caption = el('span', label, 'rich-label');
  caption.id = id + '-label';
  const storage = el('textarea');
  storage.hidden = true;
  storage.name = name;
  storage.value = value;
  storage.required = required;
  const tabs = el('div', undefined, 'email-tabs');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', tr('views'));
  const panels = {}, triggers = {};
  const error = el('p', '', 'rich-error');
  error.id = id + '-error';
  error.setAttribute('aria-live', 'polite');
  const notice = el('p', '', 'hint');
  notice.setAttribute('role', 'status');
  const imageHint = el('p', '', 'hint');
  imageHint.setAttribute('role', 'status');
  let lastImageBody;
  const cleanup = el('div', undefined, 'email-cleanup');
  const cleanMessage = el('span');
  cleanMessage.setAttribute('role','status');
  const cleanButton = button(tr('useSupported'), () => {
    if (state.issue !== 'omissions') return;
    state.raw = source.value = emailHtml(storage.value, editing);
    state.issue = '';
    validate();
    display();
    (state.mode === 'source' ? source : triggers[state.mode]).focus();
  }, 'quiet');
  cleanup.append(cleanMessage, cleanButton);
  let tabRequest = 0;
  async function openTab(key, focus = false) {
    const request = ++tabRequest;
    if (key === 'preview' && !state.issue && beforePreview && !await beforePreview()) return;
    if (request === tabRequest && root.isConnected && setMode(key) && focus) triggers[key].focus();
  }
  for (const key of ['design','source','preview']) {
    const tab = button(tr(key), () => openTab(key), 'email-tab');
    tab.id = id + '-tab-' + key;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', id + '-' + key);
    const panel = el('div', undefined, 'email-panel email-' + key + '-panel');
    panel.id = id + '-' + key;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    panels[key] = panel;
    triggers[key] = tab;
    tabs.append(tab);
  }
  tabs.addEventListener('keydown', event => {
    const keys = Object.keys(triggers);
    const index = keys.indexOf(state.mode);
    const next = { ArrowRight: (index + 1) % 3, ArrowLeft: (index + 2) % 3, Home: 0, End: 2 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    void openTab(keys[next], true);
  });

  const editor = el('div', undefined, 'rich-editable email-canvas');
  editor.contentEditable = 'true';
  editor.dataset.field = name;
  editor.setAttribute('role', 'textbox');
  editor.setAttribute('aria-multiline', 'true');
  editor.setAttribute('aria-labelledby', caption.id);
  editor.setAttribute('aria-describedby', error.id);
  if (lang) editor.lang = lang;
  const footerAttribute = 'data-alchimie-signature';
  const footerSelector = 'div[' + footerAttribute + ']';
  function footerIn(container) {
    return container.querySelector(footerSelector);
  }
  function messageText() {
    if (!storage.value.includes(footerAttribute)) return emailText(storage.value);
    const markup = storedMarkup(storage.value, editing);
    footerIn(markup)?.remove();
    return emailText(encodeEmailTree(documentTree(markup)));
  }
  const toolbar = el('div', undefined, 'email-toolbar');
  toolbar.setAttribute('role', 'group');
  toolbar.setAttribute('aria-label', t('richFormatting', {field: label}));
  const linkEntry = el('div', undefined, 'email-link-entry');
  linkEntry.hidden = true;
  const panelTitle = el('span', undefined, 'rich-label');
  const linkName = el('input'), linkUrl = el('input');
  linkName.maxLength = 500;
  linkUrl.maxLength = 2048;
  linkUrl.inputMode = 'url';
  linkUrl.placeholder = 'https://';
  const nameLabel = el('label'), urlLabel = el('label');
  nameLabel.append(panelTitle, linkName);
  urlLabel.append(el('span', tr('href')), linkUrl);
  const linkError = el('p', '', 'rich-error');
  linkError.setAttribute('role','status');
  let linkKind, linkNode, originButton, bookmark, locked = false;
  function hideLink() {
    linkEntry.hidden = true;
    linkError.textContent = '';
    linkNode = null;
  }
  function remember() {
    const selection = document.getSelection();
    if (selection?.rangeCount && editor.contains(selection.anchorNode) && editor.contains(selection.focusNode)) {
      bookmark = selection.getRangeAt(0).cloneRange();
    }
  }
  editor.addEventListener('beforeinput', event => {
    if (event.inputType !== 'insertParagraph') return;
    const selection = document.getSelection();
    if (!selection?.rangeCount || !selection.isCollapsed) return;
    const range = selection.getRangeAt(0);
    const footer = footerIn(editor);
    if (!footer?.contains(range.startContainer)) return;
    const tail = range.cloneRange();
    tail.setEnd(footer, footer.childNodes.length);
    const remaining = tail.cloneContents();
    if (remaining.textContent.trim() || remaining.querySelector('img, hr')) return;
    // Enter at the end of the signature starts an ordinary paragraph. A
    // future change of signature therefore preserves what the sender writes.
    event.preventDefault();
    const paragraph = el('p');
    paragraph.append(el('br'));
    footer.after(paragraph);
    range.selectNodeContents(paragraph);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    syncVisual();
  });
  function restoreSelection() {
    const selection = document.getSelection();
    let range = bookmark;
    if (!range || !editor.contains(range.commonAncestorContainer)) {
      range = document.createRange();
      const footer = footerIn(editor);
      if (footer && footer === editor.lastElementChild) {
        range.setStartBefore(footer);
        range.collapse(true);
      } else {
        range.selectNodeContents(editor);
        range.collapse(false);
      }
    }
    editor.focus();
    selection.removeAllRanges();
    selection.addRange(range);
    return range;
  }
  for (const event of ['keyup', 'pointerup', 'focusout']) editor.addEventListener(event, remember);
  function commit(stored, automatic = false) {
    if (stored !== storage.value) {
      undoValues.push(storage.value);
      if (undoValues.length > 50) undoValues.shift();
      redoValues.length = 0;
    }
    storage.value = state.stored = stored;
    onInput?.(stored, automatic);
    validate();
    updateHistoryButtons();
  }
  function syncVisual() {
    notice.textContent = '';
    try {
      const stored = encodeEmailTree(documentTree(editor));
      state.issue = '';
      state.raw = null;
      commit(stored);
    } catch {
      state.issue = 'tooComplex';
      onInput?.(storage.value);
      validate();
    }
    remember();
    layout.refresh();
  }
  editor.addEventListener('input', syncVisual);
  function insertTree(tree) {
    const range = restoreSelection();
    const fragment = emailFragment(encodeEmailTree(tree));
    placeFragment(range, fragment);
  }
  function placeFragment(range, fragment) {
    const last = fragment.lastChild;
    if (!last) return;
    range.deleteContents();
    // Close the current paragraph around pasted paragraphs or a new layout.
    // Keep trailing copy and inline marks in a sibling of the inserted blocks.
    if ([...fragment.children].some(child => child.matches('p, div, h1, h2, h3, h4, h5, h6, ul, ol, blockquote, table, hr'))) {
      const start = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      const block = start.closest('p, h1, h2, h3, h4, h5, h6');
      if (block && editor.contains(block)) {
        const tail = range.cloneRange();
        tail.setEnd(block, block.childNodes.length);
        const rest = block.cloneNode(false);
        rest.append(tail.extractContents());
        if (rest.textContent || rest.querySelector('img, hr, br')) block.after(rest);
        range.setStartAfter(block);
        range.collapse(true);
        if (!block.textContent && !block.querySelector('img, hr, br')) block.remove();
      }
    }
    range.insertNode(fragment);
    range.setStartAfter(last);
    range.collapse(true);
    const selection = document.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    bookmark = range.cloneRange();
    syncVisual();
  }
  function paste(event) {
    event.preventDefault();
    if (locked) return;
    const data = event.clipboardData || event.dataTransfer;
    const html = data?.getData('text/html');
    if (!html) {
      const plain = data?.getData('text/plain');
      if (plain) document.execCommand('insertText', false, plain);
      return;
    }
    try {
      const {stored, omitted} = importHtml(html, maxLength);
      remember();
      const range = restoreSelection();
      if (stored) placeFragment(range, emailFragment(stored));
      if (omitted) notice.textContent = tr('pasteCleaned');
    } catch {
      notice.textContent = tr('tooComplex');
    }
  }
  editor.addEventListener('paste', paste);
  editor.addEventListener('drop', paste);

  function command(name, argument) {
    restoreSelection();
    document.execCommand(name, false, argument);
    // Browsers differ on dispatching input for formatting-only commands.
    syncVisual();
  }
  function tools() {
    const group = el('div', undefined, 'email-tools');
    toolbar.append(group);
    return group;
  }
  function tool(group, text, key, action, commandName) {
    const control = button(text, () => { if (!locked) action(control); }, 'email-tool');
    control.title = tr(key);
    control.setAttribute('aria-label', tr(key));
    if (commandName) control.dataset.command = commandName;
    control.addEventListener('pointerdown', event => {
      remember();
      // Retain selection while thumb/mouse activates the toolbar.
      if (event.pointerType === 'mouse') event.preventDefault();
    });
    group.append(control);
    return control;
  }
  function options(group, key, choices, action) {
    const control = el('select', undefined, 'email-select');
    control.setAttribute('aria-label', tr(key));
    control.title = tr(key);
    for (const [value, text] of choices) {
      const option = el('option', tr(text)); option.value = value; control.append(option);
    }
    control.addEventListener('pointerdown', remember);
    control.addEventListener('change', () => { if (!locked) action(control.value); });
    group.append(control);
    return control;
  }
  const formatGroup = tools();
  const format = options(formatGroup, 'format', [['p','paragraph'],['h2','heading'],['h3','subheading'],['blockquote','quote']], value => command('formatBlock', value));
  const marks = [];
  for (const [key, symbol, cmd] of [
    ['bold','B','bold'], ['italic','I','italic'], ['underline','U','underline'],
    ['bullets','• ≡','insertUnorderedList'], ['numbers','1. ≡','insertOrderedList']
  ]) {
    const ctl = tool(formatGroup, symbol, key, () => command(cmd), cmd);
    ctl.setAttribute('aria-pressed','false');
    marks.push([ctl,cmd]);
  }
  const align = options(formatGroup, 'align', [['Left','left'],['Center','center'],['Right','right']], value => {
    const range = normaliseAlignmentRange(editor, restoreSelection());
    for (const block of selectedTextBlocks(editor, range, mailTextBlocks)) block.style.textAlign = value.toLowerCase();
    syncVisual();
    pressed();
  });
  tool(formatGroup, tr('clearMarks'), 'clearMarks', () => command('removeFormat'));
  const colourLabel = el('label', undefined, 'email-colour');
  const colour = el('input');
  colour.type = 'color';
  colour.value = '#342a2b';
  colour.title = tr('colour');
  colour.setAttribute('aria-label', tr('colour'));
  colour.addEventListener('pointerdown', remember);
  colour.addEventListener('change', () => { if (!locked) command('foreColor', colour.value); });
  colourLabel.append(el('span', tr('colour')), colour);
  formatGroup.append(colourLabel);
  function pressed() {
    remember();
    const selection = document.getSelection();
    if (!editor.contains(selection?.anchorNode)) return;
    for (const [ctrl,cmd] of marks) ctrl.setAttribute('aria-pressed', String(document.queryCommandState(cmd)));
    const block = String(document.queryCommandValue('formatBlock')).toLowerCase();
    format.value = ['p','h2','h3','blockquote'].includes(block) ? block : 'p';
    const anchor = selection.anchorNode;
    const alignment = getComputedStyle(anchor.nodeType === Node.ELEMENT_NODE ? anchor : anchor.parentElement).textAlign;
    align.value = alignment.endsWith('center') ? 'Center' : alignment.endsWith('right') ? 'Right' : 'Left';
  }
  for (const event of ['input','pointerup','keyup','focus']) editor.addEventListener(event, pressed);
  const insertGroup = tools();
  function openLink(kind, ctrl) {
    const range = restoreSelection();
    const node = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
    const anchor = node.closest('a');
    linkNode = anchor && editor.contains(anchor) ? anchor : null;
    linkKind = kind;
    originButton = ctrl;
    panelTitle.textContent = tr(kind === 'cta' ? 'buttonText' : 'linkText');
    linkName.value = linkNode?.textContent || range.toString();
    linkUrl.value = linkNode?.getAttribute('href') || '';
    applyLink.textContent = tr(linkNode ? 'applyLink' : 'insert');
    unlink.hidden = !linkNode;
    linkEntry.hidden = false;
    linkError.textContent = '';
    linkName.focus();
  }
  const linkTool = tool(insertGroup, tr('link'), 'link', ctrl => openLink('link', ctrl));
  linkTool.setAttribute('aria-keyshortcuts', 'Control+K Meta+K');
  editor.addEventListener('keydown', event => {
    if (!locked && (event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      remember();
      openLink('link', linkTool);
    }
  });
  tool(insertGroup, tr('cta'), 'cta', ctrl => openLink('cta', ctrl));
  tool(insertGroup, tr('rule'), 'insertRule', () => insertTree([['hr', {}],['p', {}, ['br', {}]]]));
  const historyGroup = tools();
  const undo = tool(historyGroup, '↶', 'undo', () => stepHistory(undoValues, redoValues));
  const redo = tool(historyGroup, '↷', 'redo', () => stepHistory(redoValues, undoValues));
  function updateHistoryButtons() {
    undo.disabled = !undoValues.length;
    redo.disabled = !redoValues.length;
  }
  function stepHistory(from, to) {
    if (locked || !from.length) return;
    to.push(storage.value);
    state.raw = null;
    state.issue = '';
    storage.value = state.stored = from.pop();
    fillEmailContent(editor, storage.value, editing);
    bookmark = null;
    layout.refresh();
    restoreSelection();
    onInput?.(storage.value);
    validate();
    updateHistoryButtons();
  }
  editor.addEventListener('keydown', event => {
    if ((!event.metaKey && !event.ctrlKey) || event.altKey || !['z','y'].includes(event.key.toLowerCase())) return;
    event.preventDefault();
    if (event.shiftKey || event.key.toLowerCase() === 'y') stepHistory(redoValues, undoValues);
    else stepHistory(undoValues, redoValues);
  });
  editor.addEventListener('beforeinput', event => {
    if (event.inputType !== 'historyUndo' && event.inputType !== 'historyRedo') return;
    event.preventDefault();
    if (event.inputType === 'historyUndo') stepHistory(undoValues, redoValues);
    else stepHistory(redoValues, undoValues);
  });

  function addLink() {
    const href = safeEmailHref(linkUrl.value.trim()), text = linkName.value.trim();
    const preserveLabel = linkNode && linkNode.textContent.trim() === text;
    if (!href || (!text && !(preserveLabel && linkNode.querySelector('img')))) {
      linkError.textContent = tr('needLink');
      (text ? linkUrl : linkName).focus();
      return;
    }
    const attrs = linkNode ? Object.fromEntries([...linkNode.attributes].map(attr => [attr.name, attr.value])) : {};
    attrs.href = href;
    if (linkKind === 'cta') attrs.style = 'display:inline-block;background-color:#75414b;color:#ffffff;padding:10px 18px;text-decoration:none;font-weight:bold';
    const children = preserveLabel ? documentTree(linkNode) : [text];
    if (linkNode?.isConnected) {
      bookmark = document.createRange();
      bookmark.selectNode(linkNode);
    }
    hideLink();
    insertTree([['a', attrs, ...children]]);
  }
  const linkActions = el('div', undefined, 'email-tools');
  const applyLink = button(tr('insert'), addLink, 'email-tool');
  const unlink = button(tr('unlink'), () => {
    if (locked || !linkNode || !editor.contains(linkNode)) return;
    const range = document.createRange();
    range.selectNode(linkNode);
    const content = document.createDocumentFragment();
    content.append(...linkNode.childNodes);
    linkNode.replaceWith(content);
    range.collapse(false);
    bookmark = range;
    hideLink();
    restoreSelection();
    syncVisual();
  }, 'quiet');
  linkActions.append(applyLink, unlink, button(tr('cancel'), () => { hideLink(); originButton?.focus(); }, 'quiet'));
  linkEntry.append(nameLabel, urlLabel, linkActions, linkError);
  linkEntry.addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) { event.preventDefault(); addLink(); }
    else if (event.key === 'Escape') { event.preventDefault(); hideLink(); originButton?.focus(); }
  });
  const isLocked = () => locked || !!root.closest('[inert]');
  const layout = createEmailLayout({editor,remember,syncVisual,isLocked});
  panels.design.append(toolbar, linkEntry, layout.root, editor);

  const source = el('textarea', undefined, 'email-source');
  source.spellcheck = false;
  source.autocapitalize = 'off';
  source.setAttribute('aria-label', tr('htmlName'));
  source.setAttribute('aria-describedby', id + '-hint ' + error.id);
  const hint = el('p', tr('htmlHint'), 'hint');
  hint.id = id + '-hint';
  panels.source.append(hint, source);
  source.addEventListener('input', () => {
    state.raw = source.value;
    try {
      const result = importHtml(state.raw, maxLength);
      state.issue = result.omitted ? 'omissions' : '';
      commit(result.stored);
    } catch {
      state.issue = 'tooComplex';
      onInput?.(storage.value);
      validate();
    }
    displayCleanup();
  });

  function insertMedia({type,url,caption}) {
    if (!root.isConnected || isLocked() || state.mode === 'preview') return false;
    const node = type === 'image' ? ['img', {src:url,alt:caption,style:'max-width:100%;height:auto'}] : ['a', {href:url}, caption];
    if (state.mode === 'source') {
      // A focused picker leaves the textarea selection intact. Insert after any
      // highlighted copy and keep the original HTML, including unapplied edits.
      const position = source.selectionEnd;
      const marker = 'alchimie-caret-' + crypto.randomUUID();
      const probe = document.createElement('template');
      probe.innerHTML = source.value.slice(0,position) + '<!--' + marker + '-->' + source.value.slice(position);
      const comments = document.createTreeWalker(probe.content,NodeFilter.SHOW_COMMENT);
      let caret;
      while (comments.nextNode()) {
        if (comments.currentNode.data === marker) { caret = comments.currentNode; break; }
      }
      if (!caret || caret.parentElement?.matches('table,thead,tbody,tfoot,tr,colgroup,ul,ol') ||
          (type !== 'image' && caret.parentElement?.closest('a'))) {
        notice.textContent = tr('sourceMediaCaret');
        source.focus();
        return false;
      }
      const markup = emailHtml(encodeEmailTree([node]),editing);
      source.focus();
      source.setSelectionRange(position,position);
      // Use the browser's text edit so the insertion has its own native undo step.
      if (!document.execCommand('insertText',false,markup)) {
        source.setRangeText(markup,position,position,'end');
        source.dispatchEvent(new Event('input',{bubbles:true}));
      }
      notice.textContent = '';
    } else {
      const range = restoreSelection();
      range.collapse(false);
      const end = range.endContainer;
      const anchor = (end.nodeType === Node.ELEMENT_NODE ? end : end.parentElement)?.closest('a');
      if (type !== 'image' && anchor && editor.contains(anchor)) { range.setStartAfter(anchor); range.collapse(true); }
      placeFragment(range,emailFragment(encodeEmailTree([node])));
    }
    return true;
  }
  const bodyLanguage = () => editor.lang || document.documentElement.lang;
  const mediaTools = el('div', undefined, 'email-media-tools');
  mediaTools.append(createMediaChooser({t, language:bodyLanguage, label:tr('insertFromLibrary'), choose(asset) {
    const copy = asset[bodyLanguage()] || {};
    const caption = (asset.media_type === 'image' && copy.alt) || copy.title || asset.name;
    insertMedia({type:asset.media_type,url:asset.url,caption});
  }}));
  if (mediaControls) mediaTools.append(mediaControls({t,disabled:isLocked,language:bodyLanguage,insert:insertMedia}));

  const previewTools = el('div', undefined, 'email-preview-tools');
  previewTools.setAttribute('role','group');
  previewTools.setAttribute('aria-label', tr('previewWidth'));
  const paper = el('div', undefined, 'email-preview-paper');
  const preview = createPreviewViewport(paper, 'email-preview', tr('preview'));
  for (const { id, label, width } of previewDevices) {
    const toggle = button(tr(label) + ' · ' + width + ' px', () => { state.width = id; previewSize(); }, 'email-tool');
    toggle.dataset.width = id;
    previewTools.append(toggle);
  }
  panels.preview.append(previewTools, preview);
  function previewSize() {
    const device = previewDevices.find(item => item.id === state.width) || previewDevices.at(-1);
    preview.setWidth(device.width);
    preview.dataset.width = device.id;
    for (const toggle of previewTools.children) toggle.setAttribute('aria-pressed', String(toggle.dataset.width === device.id));
  }
  function validate({ allowEmpty = false, report = false } = {}) {
    if (lastImageBody !== storage.value) {
      lastImageBody = storage.value;
      const hint = mailImageHint(t, lastImageBody);
      if (hint !== imageHint.textContent) imageHint.textContent = hint;
    }
    const message = state.issue ? tr(state.issue) : !allowEmpty && required && !messageText().trim() ? t('required') :
      maxLength && Array.from(storage.value).length > maxLength ? t('richLength', {count:maxLength}) : '';
    storage.setCustomValidity(message);
    editor.setAttribute('aria-required', String(required));
    error.textContent = report && !state.issue ? message : '';
    for (const input of [source,editor]) input.setAttribute('aria-invalid', String(Boolean(report && message)));
    if (report && message) {
      if (state.issue) setMode('source');
      else if (state.mode === 'preview') setMode('design');
      (state.mode === 'source' ? source : editor).focus();
    }
    return !message;
  }
  storage.addEventListener('invalid', event => { event.preventDefault(); validate({report:true}); });
  function displayCleanup() {
    cleanup.hidden = !state.issue;
    cleanMessage.textContent = state.issue ? tr(state.issue) : '';
    cleanButton.hidden = state.issue !== 'omissions';
  }
  function display() {
    mediaTools.hidden = state.mode === 'preview';
    layout.refresh();
    for (const [key, panel] of Object.entries(panels)) {
      const active = state.mode === key;
      panel.hidden = !active;
      triggers[key].setAttribute('aria-selected', String(active));
      triggers[key].tabIndex = active ? 0 : -1;
    }
    if (state.mode === 'source') source.value = state.raw ?? (storage.value ? emailHtml(prepareMailImages(storage.value).body, editing) : '');
    if (state.mode === 'preview') {
      fillEmailContent(paper, storage.value);
      if (!emailText(storage.value).trim()) paper.replaceChildren(el('p', tr('emptyPreview'), 'hint'));
      previewSize();
    }
    displayCleanup();
  }
  function setMode(key) {
    if (state.issue && (key === 'design' || (key === 'preview' && state.issue === 'tooComplex'))) {
      state.mode = 'source';
      display();
      source.focus();
      return false;
    }
    if (key === 'design' && state.mode !== key) {
      fillEmailContent(editor, storage.value, editing);
      bookmark = null;
    }
    hideLink();
    notice.textContent = '';
    state.mode = key;
    display();
    return true;
  }
  function signatureId() {
    if (!storage.value.includes(footerAttribute)) return '';
    return footerIn(storedMarkup(storage.value, editing))?.getAttribute(footerAttribute) || '';
  }
  function signatureSnapshot() {
    if (!storage.value.includes(footerAttribute)) return null;
    const footer = footerIn(storedMarkup(storage.value, editing));
    return footer && {id:footer.getAttribute(footerAttribute), body:encodeEmailTree(documentTree(footer))};
  }
  function setSignature(signature, {automatic = false} = {}) {
    if (locked || state.issue) return false;
    const current = signatureId();
    if ((signature?.id || '') === current) return true;
    if (signature && (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(signature.id) || !emailText(signature.body).trim())) return false;
    // Keep an active selection in the message body intact while a default
    // signature loads or the user switches signatures.
    const designing = state.mode === 'design';
    const markup = designing ? editor : storedMarkup(storage.value, editing);
    const previous = footerIn(markup);
    if (signature) {
      const wrapper = document.createElement('div');
      wrapper.setAttribute(footerAttribute, signature.id);
      wrapper.append(designing ? emailFragment(signature.body) : storedMarkup(signature.body));
      if (previous) previous.replaceWith(wrapper);
      else markup.append(wrapper);
      // A blank message opens with an editable paragraph above the footer.
      if (markup.firstChild === wrapper) {
        const paragraph = el('p'); paragraph.append(el('br'));
        wrapper.before(paragraph);
      } else if (wrapper.previousElementSibling?.matches('p:empty')) wrapper.previousElementSibling.append(el('br'));
    } else previous?.remove();
    state.raw = null;
    commit(encodeEmailTree(documentTree(markup)), automatic);
    if (!designing || !editor.contains(bookmark?.commonAncestorContainer || null)) bookmark = null;
    const first = designing ? editor.firstElementChild : null;
    if (!bookmark && first?.matches('p') && !first.textContent && !first.querySelector('img')) {
      bookmark = document.createRange();
      bookmark.selectNodeContents(first);
      bookmark.collapse(true);
    }
    display();
    return true;
  }
  function refresh(text, disabled = false) {
    locked = disabled;
    caption.textContent = text;
    toolbar.setAttribute('aria-label', t('richFormatting', {field:text}));
    editor.contentEditable = String(!disabled);
    source.readOnly = disabled;
    toolbar.inert = linkEntry.inert = mediaTools.inert = layout.root.inert = disabled;
    if (state.stored !== storage.value) {
      Object.assign(state, {stored:storage.value, raw:null, issue:''});
      undoValues.length = redoValues.length = 0;
      fillEmailContent(editor, storage.value, editing);
    }
    updateHistoryButtons();
    layout.refresh();
    validate();
  }
  root.append(caption, tabs, mediaTools, panels.design, panels.source, panels.preview, cleanup, notice, imageHint, storage, error);
  fillEmailContent(editor, value, editing);
  state.mode ||= 'design';
  display();
  refresh(label);
  return {root, storage, editor, refresh, setSignature, signatureId, signatureSnapshot,
    validate(options = {}) { return validate({report:true, ...options}); }
  };
}
