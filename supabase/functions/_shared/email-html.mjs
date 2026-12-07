import { inlineRuns, plainText, richHtml, safeMediaUrl } from './rich-text.mjs';

// Store a small element tree, never source HTML. Both the editor and the sender
// rebuild markup from the same allowlist, including when a draft came via RPC.
const prefix = '@alchimie/email:1:';
const publicSite = 'https://alchimiejourney.com';
const elements = new Set(('p div span h1 h2 h3 h4 h5 h6 strong b em i u s del small sub sup font blockquote center ' +
  'a img br hr ul ol li table caption colgroup col thead tbody tfoot tr td th').split(' '));
const dropSubtree = new Set('head title script style link meta base iframe object embed svg math canvas template noscript textarea select button input audio video'.split(' '));
const voidElements = new Set(['br', 'hr', 'img', 'col']);
const blockElements = new Set('p div h1 h2 h3 h4 h5 h6 blockquote center table caption colgroup thead tbody tfoot'.split(' '));
const cell = /^(?:td|th)$/;
const tablePart = /^(?:table|thead|tbody|tfoot|tr|th|td|col|colgroup)$/;
const unit = /^(?:0|(?:\d{1,4}(?:\.\d{1,3})?|\.\d{1,3})(?:px|em|rem|pt|%))$/i;
const isColor = value => /^(?:#[\da-f]{3,4}|#[\da-f]{6}|#[\da-f]{8}|black|silver|gray|grey|white|maroon|red|purple|fuchsia|green|lime|olive|yellow|navy|blue|teal|aqua|orange|transparent|currentcolor)$/i.test(value)
  || /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/i.test(value)
  || /^rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(?:0|1|0?\.\d{1,3})\s*\)$/i.test(value);
const isFontFamily = value => value.split(',').every(name => /^(?:[a-z][a-z\d -]*|"[a-z\d -]+"|'[a-z\d -]+')$/i.test(name.trim()));
const borderStyle = /^(?:none|solid|dashed|dotted|double)$/i;
const simpleStyles = {
  'font-weight': /^(?:normal|bold|bolder|lighter|[1-9]00)$/,
  'font-style': /^(?:normal|italic|oblique)$/, 'text-align': /^(?:left|right|center|justify|start|end)$/,
  'text-decoration': /^(?:none|underline|line-through)(?: (?:underline|line-through))?$/,
  'vertical-align': /^(?:top|middle|bottom|baseline|text-top|text-bottom|sub|super)$/,
  'border-collapse': /^(?:collapse|separate)$/, 'table-layout': /^(?:fixed|auto)$/,
  display: /^(?:block|inline|inline-block|table|table-cell|table-row)$/,
  'word-break': /^(?:normal|break-word|break-all)$/, 'overflow-wrap': /^(?:normal|break-word|anywhere)$/,
  'font-size': /^(?:xx-small|x-small|small|medium|large|x-large|xx-large)$/
};

function styleValue(property, value) {
  if (Object.hasOwn(simpleStyles, property) && simpleStyles[property].test(value)) return true;
  if (property === 'font-family') return isFontFamily(value);
  if (['color', 'background', 'background-color'].includes(property)) return isColor(value);
  if (/^(?:max-|min-)?(?:width|height)$/.test(property)) return value === 'auto' || unit.test(value);
  if (property === 'line-height') return unit.test(value) || /^(?:normal|[0-9](?:\.\d{1,3})?)$/.test(value);
  if (property === 'font-size' || property === 'letter-spacing') return unit.test(value);
  const parts = value.split(/\s+/);
  if (/^(?:margin|padding)(?:-(?:top|right|bottom|left))?$/.test(property) || property === 'border-radius' || property === 'border-spacing') {
    return parts.length <= 4 && parts.every(v => unit.test(v) || (property.startsWith('margin') && v === 'auto'));
  }
  if (/^border(?:-(?:top|bottom|right|left))?$/.test(property)) {
    if (/^(none|0)$/.test(value)) return true;
    return /^(?:\d{1,2}px|thin|medium|thick)$/i.test(parts[0]) && borderStyle.test(parts[1])
      && (parts.length === 2 || isColor(parts.slice(2).join(' ')));
  }
  if (/^border(?:-(?:top|right|bottom|left))?-color$/.test(property)) return isColor(value);
  if (/^border(?:-(?:top|right|bottom|left))?-width$/.test(property)) return parts.length <= 4 && parts.every(v => unit.test(v));
  if (/^border(?:-(?:top|right|bottom|left))?-style$/.test(property)) return parts.length <= 4 && parts.every(v => borderStyle.test(v));
  return false;
}

function cleanStyle(value, onOmit) {
  const declarations = [];
  for (const raw of value.split(';')) {
    if (!raw.trim()) continue;
    const match = /^\s*([a-z-]+)\s*:\s*([^;]+?)\s*$/i.exec(raw);
    if (!match || !styleValue(match[1].toLowerCase(), match[2])) { onOmit?.(); continue; }
    declarations.push(match[1].toLowerCase() + ':' + match[2]);
  }
  return declarations.join(';');
}

export function safeEmailHref(value) {
  if (typeof value !== 'string') return null;
  const url = value.trim();
  if (url.length <= 261 && /^mailto:[a-z\d._+'-]+@[a-z\d-]+(?:\.[a-z\d-]+)+$/i.test(url)) {
    return 'mailto:' + url.slice(7);
  }
  return safeMediaUrl(url);
}

function cleanAttributes(tag, attributes, onOmit) {
  const clean = {};
  for (const [name, raw] of Object.entries(attributes)) {
    if (typeof raw !== 'string') { onOmit?.(); continue; }
    const key = name.toLowerCase(), value = raw.trim();
    let allowed;
    if (key === 'data-alchimie-signature' && tag === 'div' && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(value)) allowed = value.toLowerCase();
    else if (key === 'style') allowed = cleanStyle(value, onOmit);
    else if (key === 'href' && tag === 'a') allowed = safeEmailHref(value);
    else if (key === 'src' && tag === 'img') allowed = safeMediaUrl(value);
    else if (key === 'alt' && tag === 'img' || key === 'title') allowed = raw;
    else if (key === 'referrerpolicy' && tag === 'img' && value === 'no-referrer') allowed = value;
    else if (key === 'dir' && /^(?:rtl|ltr|auto)$/.test(value)) allowed = value;
    else if (key === 'lang' && /^[a-z]{2,3}(?:-[a-z\d]{2,8})*$/i.test(value)) allowed = value;
    else if (key === 'align' && /^(?:center|left|right|justify)$/.test(value)) allowed = value;
    else if (key === 'valign' && /^(?:top|middle|bottom|baseline)$/.test(value) && tablePart.test(tag)) allowed = value;
    else if (key === 'role' && tag === 'table' && /^(?:presentation|none)$/.test(value)) allowed = value;
    else if (/^(?:width|height)$/.test(key) && /^(?:\d{1,4}|\d{1,3}%)$/.test(value) && (tablePart.test(tag) || tag === 'img' || tag === 'hr')) allowed = value;
    else if (/^(?:cellspacing|cellpadding|border)$/.test(key) && tag === 'table' && /^\d{1,3}$/.test(value)) allowed = value;
    else if (/^(?:colspan|rowspan)$/.test(key) && cell.test(tag) && /^[1-9]\d?$/.test(value)) allowed = value;
    else if (key === 'scope' && tag === 'th' && /^(?:col|colgroup|row|rowgroup)$/.test(value)) allowed = value;
    else if (key === 'bgcolor' && tablePart.test(tag) && isColor(value)) allowed = value;
    else if (key === 'color' && tag === 'font' && isColor(value)) allowed = value;
    else if (key === 'face' && tag === 'font' && isFontFamily(value)) allowed = value;
    else if (key === 'size' && tag === 'font' && /^[1-7]$/.test(value)) allowed = value;
    else if (key === 'start' && tag === 'ol' && /^\d{1,4}$/.test(value)) allowed = value;
    if (allowed == null) onOmit?.();
    else if (allowed || key === 'alt') clean[key] = allowed;
  }
  return clean;
}

export function cleanEmailTree(nodes, { onOmit } = {}) {
  if (!Array.isArray(nodes)) throw new TypeError('Expected an email document');
  let count = 0;
  function collect(items, target, depth) {
    for (const item of items) {
      if (++count > 12000 || depth > 64) throw new RangeError('Email structure is too large');
      if (typeof item === 'string') {
        if (item) target.push(item);
        continue;
      }
      if (!Array.isArray(item)) throw new TypeError('Expected an email element');
      const [name, attrs, ...children] = item;
      if (typeof name !== 'string' || !attrs || typeof attrs !== 'object' || Array.isArray(attrs)) throw new TypeError('Invalid email element');
      const tag = name.toLowerCase();
      if (dropSubtree.has(tag)) { onOmit?.(); continue; }
      if (!elements.has(tag)) {
        if (tag !== 'body' && tag !== 'html') onOmit?.();
        collect(children, target, depth + 1);
        continue;
      }
      const clean = cleanAttributes(tag, attrs, onOmit);
      if (tag === 'a' && !clean.href) { collect(children, target, depth + 1); continue; }
      if (tag === 'img' && !clean.src) {
        if (clean.alt) target.push(clean.alt);
        continue;
      }
      if (tag === 'img') clean.alt ??= '';
      const node = [tag, clean];
      if (!voidElements.has(tag)) collect(children, node, depth + 1);
      target.push(node);
    }
  }
  const clean = [];
  collect(nodes, clean, 0);
  return clean;
}

export function encodeEmailTree(nodes, options) {
  const tree = cleanEmailTree(nodes, options);
  return tree.length ? prefix + JSON.stringify(tree) : '';
}

function decode(value) {
  if (typeof value !== 'string' || !value.startsWith(prefix)) return null;
  try { return cleanEmailTree(JSON.parse(value.slice(prefix.length))); }
  catch { return null; }
}

export function isEmailDocument(value) { return decode(value) !== null; }

const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
function html(node, editing) {
  if (typeof node === 'string') return escape(node);
  const [tag, attrs, ...children] = node;
  const attributes = Object.entries(attrs).filter(([key]) => editing || key !== 'data-alchimie-signature')
    .map(([key, value]) => ' ' + key + '="' + escape(value).replaceAll('"', '&quot;') + '"').join('');
  const opening = '<' + tag + attributes + '>';
  return voidElements.has(tag) ? opening : opening + children.map(child => html(child, editing)).join('') + '</' + tag + '>';
}

export function emailHtml(value, { editing = false } = {}) {
  const tree = decode(value);
  if (tree === null) return richHtml(value, { inlineAlignment: true, renderRuns: runs => inlineRuns(runs, publicSite) });
  return tree.map(node => html(node, editing)).join('');
}

function text(node) {
  if (typeof node === 'string') return node.replace(/[\t\n\r\f ]+/g, ' ');
  const [tag, attrs, ...children] = node;
  if (tag === 'br' || tag === 'hr') return '\n';
  if (tag === 'img') return attrs.alt ? attrs.alt + ' (' + attrs.src + ')' : '';
  if (tag === 'ol' || tag === 'ul') {
    let index = Number(attrs.start ?? 1);
    const lines = children.map(child => Array.isArray(child) && child[0] === 'li'
      ? (tag === 'ol' ? index++ + '. ' : '• ') + text(child).trim() + '\n' : text(child));
    return '\n' + lines.join('') + '\n';
  }
  const content = children.map(text).join('');
  if (tag === 'a') return content.trim() === attrs.href ? content : content.trim() ? content + ' (' + attrs.href + ')' : attrs.href;
  if (cell.test(tag)) return content.trim() + '\t';
  if (tag === 'tr') return '\n' + content.trim() + '\n';
  if (blockElements.has(tag)) return '\n' + content + '\n';
  return content;
}

export function emailText(value) {
  const tree = decode(value);
  if (tree === null) return plainText(value, { linkOrigin: publicSite });
  return tree.map(text).join('').replace(/ +/g, ' ').replace(/[ \t]*\n[ \t]*/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
