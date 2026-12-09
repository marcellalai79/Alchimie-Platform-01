import { element as el } from '../dom.js';
import { publicPreviewLinks } from '../rich-editor.js';
import { createPreviewViewport, previewDeviceButton, previewDevices } from '../preview-devices.js';
import { hasNativeSection, renderTemplateGrid, renderNativeSection, renderTemplateBlock } from '../template-sections.mjs';
import { publishedLayout } from './block-state.mjs';
import { coverSources } from './cms-fields.js';

export function templatePreview({ kind, draft, lang, records, name, editor, device, chooseDevice }) {
  const section = el('section',undefined,'book-preview page-preview');
  const controls = el('div', undefined, 'languages book-devices');
  controls.setAttribute('role','group'); controls.setAttribute('aria-label',name('bookPreview'));
  const screen = el('div', undefined, 'book-screen template-preview');
  const published = type => records.filter(row => row.kind === type && row.published)
    .map(row => ({item_key:row.item_key,document:row.published}))
    .sort((a,b) => (a.document.order || 0) - (b.document.order || 0) || a.item_key.localeCompare(b.item_key,'en'));
  const offersPage = records.find(row => row.kind === 'offers')?.published;
  const offersAvailable = publishedLayout(offersPage, 'offers');
  const showOffers = kind !== 'home' || (offersAvailable && hasNativeSection(offersPage, 'offers', 'listing'));
  const options = {offers:showOffers ? published('offer') : [], offersAvailable, articles:published('article'), imageUrl:path => coverSources(path)[0]};
  screen.lang = lang;
  screen.innerHTML = renderTemplateGrid(draft,kind,block => block.type === 'section'
    ? renderNativeSection(kind,block.id,draft,lang,options) : renderTemplateBlock(block,lang,{imageUrl:editor.imageUrl,preview:true,layout:kind}));
  publicPreviewLinks(screen);
  void editor.previewRequestForms(screen, lang);
  const viewport = createPreviewViewport(screen,'book-viewport',name('bookPreview'));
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
