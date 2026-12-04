// Only a versioned string with the exact wire shape is interpreted as rich
// content. Unmarked editorial text, including HTML-like text, stays literal.
const prefix = '@alchimie/rich:1:';
const textTypes = new Set(['p', 'ul', 'ol']);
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

function mediaBlock(type, url, caption) {
  const safe = safeMediaUrl(url);
  if (!safe || typeof caption !== 'string' || !caption.trim()) throw new TypeError('Invalid media block');
  return { type, url: safe, caption: caption.trim() };
}

export function parseRichText(value) {
  if (typeof value !== 'string' || !value.startsWith(prefix)) return null;
  try {
    const wire = JSON.parse(value.slice(prefix.length));
    if (!Array.isArray(wire) || !wire.length) return null;
    return wire.map(block => {
      if (!Array.isArray(block)) throw new TypeError('Invalid block');
      const [type, ...items] = block;
      if (mediaTypes.has(type) && items.length === 2) return mediaBlock(type, ...items);
      if (!textTypes.has(type)) throw new TypeError('Unknown block');
      const runs = items.map(run => {
        if (typeof run === 'string') return { text: run };
        if (!Array.isArray(run) || run.length !== 2 || typeof run[0] !== 'string' || ![1, 2, 3].includes(run[1])) {
          throw new TypeError('Invalid run');
        }
        return { text: run[0], ...(run[1] & 1 ? { bold: true } : {}), ...(run[1] & 2 ? { italic: true } : {}) };
      });
      return { type, runs };
    });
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
  const plainLines = [];
  const wire = blocks.map(block => {
    if (mediaTypes.has(block?.type)) {
      const media = mediaBlock(block.type, block.url, block.caption);
      formatted = true;
      plainLines.push(media.caption);
      return [media.type, media.url, media.caption];
    }
    if (!textTypes.has(block?.type) || !Array.isArray(block.runs)) throw new TypeError('Invalid text block');
    let text = '';
    const encoded = [block.type];
    for (const run of block.runs) {
      if (typeof run?.text !== 'string') throw new TypeError('Invalid text run');
      if (!run.text) continue;
      const flags = (run.bold === true ? 1 : 0) | (run.italic === true ? 2 : 0);
      const last = encoded.at(-1);
      if (encoded.length > 1 && !flags && typeof last === 'string') encoded[encoded.length - 1] += run.text;
      else if (Array.isArray(last) && last[1] === flags) last[0] += run.text;
      else encoded.push(flags ? [run.text, flags] : run.text);
      text += run.text;
      if (flags) formatted = true;
    }
    plainLines.push(text);
    if (block.type !== 'p') formatted = true;
    return encoded;
  });
  const plain = plainLines.join('\n');
  if (!plain.trim() || (!formatted && !plain.startsWith(prefix))) return plain;
  return prefix + JSON.stringify(wire);
}

function listPrefix(type, number) {
  if (type === 'ul') return '• ';
  return type === 'ol' ? number + '. ' : '';
}

export function plainText(value, { media = true } = {}) {
  const blocks = parseRichText(value);
  if (!blocks) return stringValue(value);
  let ordinal = 0;
  return blocks.map(block => {
    ordinal = block.type === 'ol' ? ordinal + 1 : 0;
    if (mediaTypes.has(block.type)) return media ? block.caption + ' (' + block.url + ')' : block.caption;
    return listPrefix(block.type, ordinal) + block.runs.map(run => run.text).join('');
  }).join('\n');
}

export function inlineRuns(runs) {
  return runs.map(run => {
    let html = withBreaks(run.text);
    if (run.italic) html = '<em>' + html + '</em>';
    if (run.bold) html = '<strong>' + html + '</strong>';
    return html;
  }).join('');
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

export function richHtml(value, { media = true, renderRuns = inlineRuns } = {}) {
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
    html.push(list ? '<li>' + body + '</li>' : '<p>' + (body || '<br>') + '</p>');
  }
  if (list) html.push('</' + list + '>');
  return html.join('');
}
