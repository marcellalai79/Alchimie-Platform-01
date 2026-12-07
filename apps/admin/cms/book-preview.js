import { templateBlocks, renderTemplateBlock } from '../template-sections.mjs';
import { element as el } from '../dom.js';
import { plainText, richHtml } from '../rich-text.mjs';
import { coverSources } from './cms-fields.js';
import { publicPreviewLinks } from '../rich-editor.js';
import { createPreviewViewport, previewDevices } from '../preview-devices.js';

export function createBookPreview({ name, lang, draft, localUrl, hasRetreat, device, chooseDevice, imageUrl }) {
  const root = el('section', undefined, 'book-preview');
  const controls = el('div', undefined, 'languages book-devices');
  const heading = el('h2', name('bookPreview'));
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', name('bookPreview'));
  const screen = el('div', undefined, 'book-screen');
  const viewport = createPreviewViewport(screen, 'book-viewport', name('bookPreview'));
  const page = el('article', undefined, 'book-main');
  page.lang = lang;
  const title = el('h1'), photo = el('img', undefined, 'book-photo');
  photo.referrerPolicy = 'no-referrer';
  const intro = el('div', undefined, 'book-intro cms-prose');
  const author = el('div', undefined, 'book-author cms-prose');
  const actions = el('div', undefined, 'book-actions');
  const availability = el('div', undefined, 'cms-prose');
  const buy = el('a', undefined, 'brand-button'), retreat = el('a', undefined, 'brand-link');
  const amazon = window.AlchimieConfig?.bookAmazonUrl;
  if (amazon) buy.href = amazon;
  retreat.href = 'https://alchimiejourney.com/offers/?lang=' + lang + '#earth-to-heart';
  for (const link of [buy, retreat]) { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
  actions.append(amazon ? buy : availability);
  const retreatActions = el('div', undefined, 'book-actions');
  retreatActions.append(retreat);
  const native = {heading:title, cover:photo, intro, author, purchase:actions, retreat:hasRetreat ? retreatActions : null};
  function layout() {
    const nodes = templateBlocks(draft,'book').map(block => {
      if (block.type === 'section') return native[block.id];
      const section = el('div');
      section.innerHTML = renderTemplateBlock(block,lang,{imageUrl});
      return section.firstElementChild;
    });
    page.replaceChildren(...nodes.filter(Boolean));
    publicPreviewLinks(page);
  }
  layout();
  screen.append(page);
  root.append(heading, controls, viewport);

  function switchDevice(value) {
    device = value;
    chooseDevice(value);
    for (const option of controls.children) option.setAttribute('aria-pressed', String(option.dataset.device === value));
    viewport.scrollTop = 0;
    viewport.setWidth(previewDevices.find(option => option.id === device).width);
  }
  for (const { id, label, width } of previewDevices) {
    const toggle = el('button', undefined, 'quiet');
    const widthLabel = name('previewWidth') + ' ' + width + ' px';
    toggle.append(el('span', name(label)), el('small', widthLabel));
    toggle.setAttribute('aria-label', name(label) + ', ' + widthLabel);
    toggle.type = 'button';
    toggle.dataset.device = id;
    toggle.addEventListener('click', () => switchDevice(id));
    controls.append(toggle);
  }
  switchDevice(device);
  let currentSource;
  function update(key) {
    if (key === 'blocks') layout();
    const copy = draft[lang];
    if (!key || key === 'image') {
      const [src, fallback] = coverSources(draft.image, localUrl());
      if (currentSource !== src) {
        currentSource = src;
        photo.onerror = fallback ? () => { photo.onerror = null; photo.src = fallback; } : null;
        if (src) photo.src = src;
        else photo.removeAttribute('src');
      }
      photo.hidden = !src;
    }
    if (!key || key === 'coverSize') page.dataset.coverSize = draft.coverSize === 'medium' ? 'medium' : 'large';
    if (!key || key === 'heading') title.textContent = plainText(copy.heading || '', { media: false });
    if (!key || key === 'photo') photo.alt = plainText(copy.photo || '', { media: false });
    if (!key || key === 'intro') intro.innerHTML = richHtml(copy.intro || '', { media: false });
    if (!key || key === 'author') author.innerHTML = richHtml(copy.author || '', { media: false });
    if (!key || key === 'availability') availability.innerHTML = richHtml(copy.availability || '', { media: false });
    if (!key || key === 'buy') buy.textContent = plainText(copy.buy || '', { media: false });
    if (!key || ['intro', 'author', 'availability'].includes(key)) publicPreviewLinks(page);
    if (!key || key === 'retreat') retreat.textContent = plainText(copy.retreat || '', { media: false });
  }
  update();
  return { root, update };
}
