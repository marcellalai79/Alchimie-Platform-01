import { richHtml, safeRichHref } from './rich-text.mjs';
import { orderedBlocks } from './block-tree.mjs';

const entities = { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' };
const escape = text => typeof text === 'string' ? text.replace(/[&<>"']/g, char => entities[char]) : '';

// Storage names can include spaces and accented characters. Decode each segment
// separately, as the Hosting media sync does, so a name cannot change folders.
export function safePageImage(path) {
  if (typeof path !== 'string' || path.length > 2048 || !/^\/(?:assets|media)\//.test(path) || /[\s?#\\\p{Cc}]/u.test(path)) return null;
  try {
    const parts = path.slice(1).split('/').map(decodeURIComponent);
    if (parts.some(part => !part || part.startsWith('.') || /[/\\\p{Cc}]|%[a-f\d]{2}/iu.test(part))) return null;
    return /\.(?:webp|jpe?g|png)$/i.test(parts.at(-1)) ? path : null;
  } catch { return null; }
}

export function validModuleKey(value) {
  return typeof value === 'string' && value.length <= 96 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

// The caller may resolve a validated local path to a pending upload in admin.
export function renderPageBlock(block, lang, { imageUrl = path => path, lazy = false, allowLink = () => true, preview = false, layout = 'page' } = {}) {
  const text = block[lang] || {};
  const prose = () => `<div class="cms-prose">${richHtml(text.body || '', { media:false })}</div>`;
  let content;
  let classes = 'page-block page-' + block.type;
  switch (block.type) {
    case 'request-form': {
      if (!validModuleKey(block.moduleKey)) return '';
      if (preview) {
        content = escape(lang === 'it' ? 'Modulo di richiesta' : 'Request form') + ' · ' + escape(block.moduleKey);
        break;
      }
      return `<alchimie-request-form class="${classes}" data-layout="${escape(layout)}" lang="${lang}" data-block-id="${escape(block.id)}" data-module-key="${escape(block.moduleKey)}" hidden></alchimie-request-form>`;
    }
    case 'text': content = prose(); break;
    case 'quote': {
      const credit = text.attribution ? `<figcaption>${escape(text.attribution)}</figcaption>` : '';
      content = `<figure><blockquote>${prose()}</blockquote>${credit}</figure>`;
      break;
    }
    case 'image':
    case 'image-text': {
      const path = safePageImage(block.image);
      const src = imageUrl(path, block);
      const image = src ? `<img src="${escape(src)}" alt="${escape(text.alt)}" decoding="async"${lazy ? ' loading="lazy"' : ''}>` : '';
      const caption = text.caption ? `<figcaption>${escape(text.caption)}</figcaption>` : '';
      content = `<figure>${image}${caption}</figure>` + (block.type === 'image-text' ? prose() : '');
      classes += block.size === 'medium' ? ' page-medium' : ' page-large';
      if (block.fit === 'cover') classes += ' page-crop';
      break;
    }
    case 'button': {
      const href = safeRichHref(text.href);
      if (!href || !text.label?.trim() || !allowLink(href)) return '';
      content = `<a class="brand-button" href="${escape(href)}">${escape(text.label)}</a>`;
      break;
    }
    default: return '';
  }
  return `<div class="${classes}" data-block-id="${escape(block.id)}">${content}</div>`;
}

export function renderPageBlocks(blocks, lang, { imageUrl, allowLink, fallbackAction, fallback = false, preview = false } = {}) {
  if (!['en','it'].includes(lang)) throw new TypeError('Unknown page language');
  const sections = [];
  let hasAction = false;
  for (const block of orderedBlocks(blocks)) {
    const content = renderPageBlock(block, lang, { imageUrl, allowLink, lazy: sections.length > 0, preview });
    if (!content) continue;
    sections.push(content);
    if (block.type === 'button') hasAction = true;
  }
  if (fallback && !hasAction && blocks.length) {
    const action = fallbackAction || { href:'/offers/?lang=' + lang, label:lang === 'it' ? 'Esplora le proposte di Alchimie' : 'Explore Alchimie Offers' };
    sections.push(`<div class="page-block page-button"><a class="brand-button" href="${escape(action.href)}">${escape(action.label)}</a></div>`);
  }
  return sections.join('\n');
}

export function renderPageContent(document, lang, options) {
  const copy = document[lang] || {};
  const sections = renderPageBlocks(document.blocks || [], lang, { ...options, fallback:true });
  return `<article class="page-blocks" lang="${lang}"><header class="page-heading"><h1>${escape(copy.title)}</h1></header>${sections}</article>`;
}
