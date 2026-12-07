import { element as el, button } from '../dom.js';
import { publicPreviewLinks } from '../rich-editor.js';
import { createPreviewViewport, previewDevices } from '../preview-devices.js';
import { templateBlocks, renderNativeSection, renderTemplateBlock } from '../template-sections.mjs';
import { coverSources } from './cms-fields.js';

export function templatePreview({ kind, draft, lang, records, name, editor, device, chooseDevice }) {
  const section = el('section',undefined,'book-preview page-preview');
  const controls = el('div', undefined, 'languages book-devices');
  controls.setAttribute('role','group'); controls.setAttribute('aria-label',name('bookPreview'));
  const screen = el('div', undefined, 'book-screen template-preview');
  const published = type => records.filter(row => row.kind === type && row.published)
    .map(row => ({item_key:row.item_key,document:row.published}))
    .sort((a,b) => (a.document.order || 0) - (b.document.order || 0) || a.item_key.localeCompare(b.item_key,'en'));
  const options = {offers:published('offer'), articles:published('article'), imageUrl:path => coverSources(path)[0]};
  screen.lang = lang;
  screen.innerHTML = templateBlocks(draft,kind).map(block => block.type === 'section'
    ? renderNativeSection(kind,block.id,draft,lang,options) : renderTemplateBlock(block,lang,{imageUrl:editor.imageUrl})).join('');
  publicPreviewLinks(screen);
  const viewport = createPreviewViewport(screen,'book-viewport',name('bookPreview'));
  function select(id) {
    for (const control of controls.children) control.setAttribute('aria-pressed',String(control.dataset.device === id));
    viewport.scrollTop = 0;
    viewport.setWidth(previewDevices.find(option => option.id === id).width);
    chooseDevice(id);
  }
  for (const {id,label,width} of previewDevices) {
    const control = button(name(label)+' · '+width+' px',() => select(id),'quiet');
    control.dataset.device = id; controls.append(control);
  }
  section.append(controls,viewport);
  select(device);
  return section;
}
