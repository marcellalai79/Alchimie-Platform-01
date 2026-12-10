import { hasNativeSection, renderTemplateGrid, renderTemplateBlock } from '../template-sections.mjs';
import { publishedBookUrl } from '../site-settings-offers.mjs';
import { publishedLayout } from './block-state.mjs';
import { element as el } from '../dom.js';
import { plainText, richHtml } from '../rich-text.mjs';
import { coverSources } from './cms-fields.js';
import { publicPreviewLinks } from '../rich-editor.js';
import { createPreviewViewport, previewDeviceButton, previewDevices } from '../preview-devices.js';

export function createBookPreview({ name, lang, draft, localUrl, records, device, chooseDevice, imageUrl, previewRequestForms, blockId, previewLabel = name('bookPreview') }) {
  const root = el('section', undefined, 'book-preview');
  const controls = el('div', undefined, 'languages book-devices');
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', previewLabel);
  const screen = el('div', undefined, 'book-screen');
  const viewport = createPreviewViewport(screen, 'book-viewport', previewLabel);
  const page = el('article', undefined, 'book-main');
  page.lang = lang;
  const title = el('h1'), photo = el('img', undefined, 'book-photo');
  photo.referrerPolicy = 'no-referrer';
  const intro = el('div', undefined, 'book-intro cms-prose');
  const author = el('div', undefined, 'book-author cms-prose');
  const actions = el('div', undefined, 'book-actions');
  const availability = el('div', undefined, 'cms-prose');
  const buy = el('a', undefined, 'brand-button'), retreat = el('a', undefined, 'brand-link');
  const amazon = publishedBookUrl(window.AlchimieSiteOverrides, window.AlchimieSiteSettings, window.AlchimieConfig?.bookAmazonUrl);
  if (amazon) buy.href = amazon;
  retreat.href = 'https://alchimiejourney.com/offers/?lang=' + lang + '#earth-to-heart';
  for (const link of [buy, retreat]) { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
  actions.append(amazon ? buy : availability);
  const retreatActions = el('div', undefined, 'book-actions');
  retreatActions.append(retreat);
  const offers = records.find(row => row.kind === 'offers')?.published;
  const hasRetreat = publishedLayout(offers,'offers') && hasNativeSection(offers,'offers','listing') &&
    records.some(row => row.kind === 'offer' && row.item_key === 'earth-to-heart' && row.published && !row.archived);
  const native = {heading:title, cover:photo, intro, author, purchase:actions, retreat:hasRetreat ? retreatActions : null};
  let currentSource;
  function layout() {
    page.innerHTML = renderTemplateGrid(draft,'book',block => {
      if (blockId && block.id !== blockId) return '';
      if (block.type !== 'section') return renderTemplateBlock(block,lang,{imageUrl,preview:true,layout:'book'});
      if (!Object.hasOwn(native,block.id) || !native[block.id] || (block.id === 'cover' && !currentSource)) return '';
      return '<template data-book-native="' + block.id + '"></template>';
    });
    for (const slot of page.querySelectorAll('template[data-book-native]')) slot.replaceWith(native[slot.dataset.bookNative]);
    publicPreviewLinks(page);
    void previewRequestForms?.(page, lang);
  }
  screen.append(page);
  if (!blockId) root.append(el('h2',previewLabel));
  root.append(controls,viewport);

  function switchDevice(value) {
    device = value;
    chooseDevice(value);
    for (const option of controls.children) option.setAttribute('aria-pressed', String(option.dataset.device === value));
    viewport.scrollTop = 0;
    viewport.setWidth(previewDevices.find(option => option.id === device).width);
  }
  for (const option of previewDevices) controls.append(previewDeviceButton(option, name, switchDevice));
  switchDevice(device);
  function update(key) {
    const hadCover = Boolean(currentSource);
    const copy = draft[lang];
    if ((!blockId || blockId === 'cover') && (!key || key === 'image')) {
      const [src, fallback] = coverSources(draft.image, localUrl?.());
      if (currentSource !== src) {
        currentSource = src;
        photo.onerror = fallback ? () => { photo.onerror = null; photo.src = fallback; } : null;
        if (src) photo.src = src;
        else photo.removeAttribute('src');
      }
      photo.hidden = !src;
    }
    if (!key || key === 'blocks' || hadCover !== Boolean(currentSource)) layout();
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
