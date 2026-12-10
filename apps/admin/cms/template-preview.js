import { element as el } from '../dom.js';
import { formattedCopy, publicPreviewLinks } from '../rich-editor.js';
import { createPreviewViewport, previewDeviceButton, previewDevices } from '../preview-devices.js';
import { hasNativeSection, templateBlocks, renderNativeSection, renderTemplateBlock } from '../template-sections.mjs';
import { renderBlockGrid, renderPageBlock } from '../page-blocks.mjs';
import { publishedLayout } from './block-state.mjs';
import { coverSources } from './cms-fields.js';

export function publishedRecords(records, kind) {
  return records.filter(row => row.kind === kind && row.published && !row.archived)
    .sort((a,b) => (a.published.order ?? 0) - (b.published.order ?? 0) || a.item_key.localeCompare(b.item_key,'en'));
}

export function offerPreview(draft, lang, t) {
  const panel = el('article',undefined,'cms-preview');
  panel.lang = lang;
  const copy = draft[lang] || {};
  const [src, fallback] = coverSources(draft.image);
  if (src) {
    const photo = el('img');
    if (fallback) photo.addEventListener('error', () => { photo.src = fallback; }, {once:true});
    photo.src = src;
    photo.alt = copy.photo || '';
    panel.append(photo);
  }
  panel.append(el('h2',copy.title || t('offer')));
  if (copy.sub) panel.append(el('p',copy.sub));
  if (copy.lede) panel.append(formattedCopy(copy.lede));
  if (copy.desc) panel.append(formattedCopy(copy.desc));
  for (const [heading, text] of copy.facts || []) panel.append(el('h3',heading),el('p',text));
  if (copy.homePrice) panel.append(el('p',copy.homePrice));
  return panel;
}

export function templatePreview({ kind, draft, lang, records, name, editor, device, chooseDevice, blockId, previewLabel = name('bookPreview'), localImageUrl }) {
  const section = el('section',undefined,'book-preview page-preview');
  const controls = el('div', undefined, 'languages book-devices');
  controls.setAttribute('role','group'); controls.setAttribute('aria-label',previewLabel);
  const screen = el('div', undefined, 'book-screen template-preview');
  const published = type => publishedRecords(records,type).map(row => ({item_key:row.item_key,document:row.published}));
  const offersPage = records.find(row => row.kind === 'offers')?.published;
  const offersAvailable = publishedLayout(offersPage, 'offers');
  const showOffers = kind !== 'home' || (offersAvailable && hasNativeSection(offersPage, 'offers', 'listing'));
  const options = {siteSettings:window.AlchimieSiteSettings, offers:showOffers ? published('offer') : [], offersAvailable, articles:published('article'),
    imageUrl:path => coverSources(path)[0], localImageUrl, preview:true};
  screen.lang = lang;
  const blocks = kind === 'page' ? draft.blocks : templateBlocks(draft,kind);
  const canvas = kind === 'page' ? el('article',undefined,'page-blocks') : screen;
  const renderCustom = kind === 'page' ? renderPageBlock : renderTemplateBlock;
  canvas.innerHTML = renderBlockGrid(blocks,block => {
    if (blockId && block.id !== blockId) return '';
    return block.type === 'section'
      ? renderNativeSection(kind,block.id,draft,lang,options)
      : renderCustom(block,lang,{imageUrl:editor.imageUrl,preview:true,layout:kind});
  });
  if (canvas !== screen) screen.append(canvas);
  publicPreviewLinks(screen);
  void editor.previewRequestForms(screen, lang);
  const viewport = createPreviewViewport(screen,'book-viewport',previewLabel);
  function select(id) {
    for (const control of controls.children) control.setAttribute('aria-pressed',String(control.dataset.device === id));
    viewport.scrollTop = 0;
    viewport.setWidth(previewDevices.find(option => option.id === id).width);
    chooseDevice(id);
  }
  for (const option of previewDevices) controls.append(previewDeviceButton(option, name, select));
  section.append(controls,viewport);
  select(device);
  return section;
}
