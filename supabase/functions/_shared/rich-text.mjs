// Only a versioned string with the exact wire shape is interpreted as rich
// content. Unmarked editorial text, including HTML-like text, stays literal.
const legacyPrefix = '@alchimie/rich:1:';
const editorialPrefix = '@alchimie/rich:2:';
const textTypes = new Set(['p', 'ul', 'ol']);
const editorialTypes = new Set(['h2', 'h3', 'blockquote']);
const mediaTypes = new Set(['image', 'video', 'audio']);
const escapeText = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const escapeAttribute = text => escapeText(text).replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const withBreaks = text => escapeText(text).replace(/\r\n|[\r\n]/g, '<br>');
const stringValue = value => typeof value === 'string' ? value : '';

export function safeMediaUrl(value) {
  if (typeof value !== 'string' || value.length > 2048 || !/^https:\/\/[^/]/i.test(value)
    || /[\s\\\x00-\x1f\x7f]|%(?:0[\da-f]|1[\da-f]|7f)/i.test(value)) return null;
  try {
    const url = new URL(value);
    if (!url.hostname || url.username || url.password || value.slice(8).split(/[/?#]/, 1)[0].includes('@')) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function safeRichHref(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  if (/^mailto:[a-z\d._+'-]+@[a-z\d-]+(?:\.[a-z\d-]+)+$/i.test(value) && value.length <= 261) {
    return 'mailto:' + value.slice(7);
  }
  if (!value.startsWith('/')) return safeMediaUrl(value);
  const path = value.split(/[?#]/, 1)[0];
  if (path.startsWith('//') || /[\s\\\p{Cc}\p{Cf}]|%(?:0[\da-f]|1[\da-f]|7f)|%(?![\da-f]{2})/iu.test(value) ||
      /%(?:2f|5c|25)|\/(?:\.|%2e){1,2}(?:\/|$)/i.test(path)) return null;
  const url = new URL(value, 'https://alchimiejourney.com');
  return url.pathname + url.search + url.hash;
}

function mediaBlock(type, url, caption) {
  const safe = safeMediaUrl(url);
  if (!safe || typeof caption !== 'string' || !caption.trim()) throw new TypeError('Invalid media block');
  return { type, url: safe, caption: caption.trim() };
}

export function parseRichText(value) {
  if (typeof value !== 'string') return null;
  const editorial = value.startsWith(editorialPrefix);
  if (!editorial && !value.startsWith(legacyPrefix)) return null;
  try {
    const wire = JSON.parse(value.slice(editorial ? editorialPrefix.length : legacyPrefix.length));
    if (!Array.isArray(wire) || !wire.length) return null;
    let hasEditorialFormat = false;
    const blocks = wire.map(block => {
      if (!Array.isArray(block)) throw new TypeError('Invalid block');
      const [type, ...items] = block;
      let align;
      if (editorial && items[0] && typeof items[0] === 'object' && !Array.isArray(items[0])) {
        const options = items.shift();
        if (Object.keys(options).length !== 1 || !['center', 'right'].includes(options.align)) throw new TypeError('Invalid block options');
        align = options.align;
        hasEditorialFormat = true;
      }
      if (mediaTypes.has(type) && items.length === 2) {
        const media = mediaBlock(type, ...items);
        if (align) media.align = align;
        return media;
      }
      if (editorial && editorialTypes.has(type)) hasEditorialFormat = true;
      else if (!textTypes.has(type)) throw new TypeError('Unknown block');
      const runs = items.map(run => {
        if (typeof run === 'string') return { text: run };
        if (!Array.isArray(run) || typeof run[0] !== 'string') throw new TypeError('Invalid run');
        const linked = editorial && run.length === 3;
        if ((!linked && run.length !== 2) || !Number.isInteger(run[1]) || run[1] < (linked ? 0 : 1) || run[1] > (editorial ? 7 : 3)) {
          throw new TypeError('Invalid run');
        }
        const result = { text: run[0], ...(run[1] & 1 ? { bold: true } : {}), ...(run[1] & 2 ? { italic: true } : {}) };
        if (run[1] & 4) {
          result.underline = true;
          hasEditorialFormat = true;
        }
        if (linked) {
          result.href = safeRichHref(run[2]);
          if (!result.href) throw new TypeError('Invalid link');
          hasEditorialFormat = true;
        }
        return result;
      });
      return align ? { type, align, runs } : { type, runs };
    });
    // V2 is reserved for its new features, preserving old literal strings
    // that happened to resemble a V2 prefix followed by a V1 document.
    return editorial && !hasEditorialFormat ? null : blocks;
  } catch {
    return null;
  }
}

export function richBlocks(value) {
  return parseRichText(value) ?? stringValue(value).split(/\r\n|[\r\n]/).map(text => ({ type: 'p', runs: text ? [{ text }] : [] }));
}

export function serializeRichText(blocks) {
  if (!Array.isArray(blocks)) throw new TypeError('Invalid document');
  let formatted = false;
  let editorial = false;
  const plainLines = [];
  const wire = blocks.map(block => {
    const encoded = [block?.type];
    if (block?.align !== undefined && block.align !== 'left') {
      if (!['center', 'right'].includes(block.align)) throw new TypeError('Invalid alignment');
      encoded.push({ align: block.align });
      editorial = true;
    }
    if (mediaTypes.has(block?.type)) {
      const media = mediaBlock(block.type, block.url, block.caption);
      formatted = true;
      plainLines.push(media.caption);
      return [...encoded, media.url, media.caption];
    }
    if ((!textTypes.has(block?.type) && !editorialTypes.has(block?.type)) || !Array.isArray(block.runs)) throw new TypeError('Invalid text block');
    if (editorialTypes.has(block.type)) editorial = true;
    let text = '';
    for (const run of block.runs) {
      if (typeof run?.text !== 'string') throw new TypeError('Invalid text run');
      if (!run.text) continue;
      const flags = (run.bold === true ? 1 : 0) | (run.italic === true ? 2 : 0) | (run.underline === true ? 4 : 0);
      const href = run.href === undefined ? undefined : safeRichHref(run.href);
      if (href === null) throw new TypeError('Invalid link');
      const last = encoded.at(-1);
      if (encoded.length > 1 && !flags && !href && typeof last === 'string') encoded[encoded.length - 1] += run.text;
      else if (Array.isArray(last) && last[1] === flags && last[2] === href) last[0] += run.text;
      else if (href) encoded.push([run.text, flags, href]);
      else encoded.push(flags ? [run.text, flags] : run.text);
      text += run.text;
      if (flags) formatted = true;
      if (href || run.underline === true) editorial = true;
    }
    plainLines.push(text);
    if (block.type !== 'p') formatted = true;
    return encoded;
  });
  const plain = plainLines.join('\n');
  if (!plain.trim() || (!formatted && !editorial && !plain.startsWith(legacyPrefix) && !plain.startsWith(editorialPrefix))) return plain;
  return (editorial ? editorialPrefix : legacyPrefix) + JSON.stringify(wire);
}

function listPrefix(type, number) {
  if (type === 'ul') return '• ';
  return type === 'ol' ? number + '. ' : '';
}

// A label can contain several differently formatted runs. Render one destination
// for the entire label, both in HTML and in the plain alternative of an email.
function linkedRuns(runs, origin, renderRun, renderLink) {
  let output = '';
  for (let index = 0; index < runs.length;) {
    const run = runs[index++];
    let content = renderRun(run);
    const href = safeRichHref(run.href);
    if (href) {
      while (index < runs.length && runs[index].href === run.href) content += renderRun(runs[index++]);
      content = renderLink(content, origin && href.startsWith('/') ? origin + href : href);
    }
    output += content;
  }
  return output;
}

export function plainText(value, { media = true, linkOrigin } = {}) {
  const blocks = parseRichText(value);
  if (!blocks) return stringValue(value);
  let ordinal = 0;
  return blocks.map(block => {
    ordinal = block.type === 'ol' ? ordinal + 1 : 0;
    if (mediaTypes.has(block.type)) return media ? block.caption + ' (' + block.url + ')' : block.caption;
    const text = linkOrigin
      ? linkedRuns(block.runs, linkOrigin, run => run.text, (label, href) => label.trim() === href ? label : label + ' (' + href + ')')
      : block.runs.map(run => run.text).join('');
    return listPrefix(block.type, ordinal) + text;
  }).join('\n');
}

export function inlineRuns(runs, linkOrigin) {
  return linkedRuns(runs, linkOrigin, run => {
    let html = withBreaks(run.text);
    if (run.underline) html = '<u>' + html + '</u>';
    if (run.italic) html = '<em>' + html + '</em>';
    if (run.bold) html = '<strong>' + html + '</strong>';
    return html;
  }, (label, href) => '<a href="' + escapeAttribute(href) + '">' + label + '</a>');
}

function mediaHtml(block, showMedia) {
  const caption = escapeText(block.caption);
  if (!showMedia) return caption;
  const url = escapeAttribute(block.url);
  if (block.type === 'image') {
    return '<img src="' + url + '" alt="' + escapeAttribute(block.caption) + '" referrerpolicy="no-referrer" style="max-width:100%;height:auto"><br>' + caption;
  }
  return '<a href="' + url + '">' + caption + '</a>';
}

export function richInlineHtml(value, { media = true } = {}) {
  const blocks = parseRichText(value);
  if (!blocks) return withBreaks(stringValue(value));
  let ordinal = 0;
  return blocks.map(block => {
    ordinal = block.type === 'ol' ? ordinal + 1 : 0;
    return mediaTypes.has(block.type) ? mediaHtml(block, media) : listPrefix(block.type, ordinal) + inlineRuns(block.runs);
  }).join('<br>');
}

export function richHtml(value, { media = true, renderRuns = inlineRuns, inlineAlignment = false } = {}) {
  const blocks = parseRichText(value);
  if (!blocks) return '<p>' + renderRuns([{ text: stringValue(value) }]) + '</p>';
  const html = [];
  let list = '';
  for (const block of blocks) {
    const nextList = block.type === 'ul' || block.type === 'ol' ? block.type : '';
    if (list !== nextList) {
      if (list) html.push('</' + list + '>');
      list = nextList;
      if (list) html.push('<' + list + '>');
    }
    const body = mediaTypes.has(block.type) ? mediaHtml(block, media) : renderRuns(block.runs);
    const tag = list ? 'li' : editorialTypes.has(block.type) ? block.type : 'p';
    let alignment = '';
    if (block.align) {
      alignment = inlineAlignment ? ' style="text-align:' + block.align + '"' : ' class="rich-align-' + block.align + '"';
    }
    html.push('<' + tag + alignment + '>' + (body || (list ? '' : '<br>')) + '</' + tag + '>');
  }
  if (list) html.push('</' + list + '>');
  return html.join('');
}
