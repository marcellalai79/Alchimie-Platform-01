import { copyFile, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const marker = '<!-- admin-help-guides -->';
const panelUrl = 'https://back.alchimiejourney.com/';
const imageUrl = panelUrl + 'help/images/';
const imageName = /^[a-z0-9]+(?:-[a-z0-9]+)*\.webp$/;
const entities = { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' };
const escape = text => text.replace(/[&<>"']/g, char => entities[char]);

function inline(text, routes) {
  const tokens = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\[\]]+)\]\(([^)\n]+)\)/g;
  const result = [];
  let end = 0;
  for (const match of text.matchAll(tokens)) {
    result.push(escape(text.slice(end, match.index)));
    const [, code, bold, label, href] = match;
    if (code !== undefined) result.push('<code>' + escape(code) + '</code>');
    else if (bold !== undefined) result.push('<strong>' + inline(bold, routes) + '</strong>');
    else {
      const caption = inline(label, routes);
      const target = href.startsWith(panelUrl) ? href.slice(panelUrl.length) : href;
      result.push(routes.has(target) ? '<a href="' + escape(target) + '">' + caption + '</a>' : caption);
    }
    end = match.index + match[0].length;
  }
  return result.join('') + escape(text.slice(end));
}

const heading = /^(#{1,2})\s+(.+)$/;
const listItem = /^ {0,3}(?:(\d{1,9})\.|[-+*])\s+(.+)$/;
const fence = /^ {0,3}(`{3,})[^`]*$/;
const startsImage = /^ {0,3}!\[/;
const isNewBlock = line => heading.test(line) || listItem.test(line) || fence.test(line) || startsImage.test(line);

function markdownBlocks(source, routes, lang) {
  const lines = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i++];
    if (!line.trim()) continue;
    const opening = line.match(fence);
    if (opening) {
      const contents = [];
      while (i < lines.length && !(/^`+$/.test(lines[i].trim()) && lines[i].trim().length >= opening[1].length)) {
        contents.push(lines[i++]);
      }
      if (i === lines.length) throw new Error('Unclosed code fence in help guide');
      i++;
      blocks.push({tag:'pre', content:'<code>' + escape(contents.join('\n')) + '</code>'});
      continue;
    }
    if (startsImage.test(line)) {
      const image = /^!\[((?:\\.|[^\]\\])*)\]\(([^\s()]+)\)$/.exec(line.trim());
      const alt = image?.[1].replace(/\\([\\\[\]])/g, '$1').trim();
      const file = image?.[2].startsWith(imageUrl) ? image[2].slice(imageUrl.length) : '';
      if (!alt || !imageName.test(file)) throw new Error('Invalid help image or missing alternative text');
      const path = '/help/images/' + file;
      const enlarge = lang === 'it' ? 'Ingrandisci immagine' : 'Enlarge image';
      blocks.push({tag:'figure', image:file, content:'<a class="help-image-link" href="' + path +
        '" target="_blank" rel="noopener noreferrer"><img src="' + path + '" alt="' + escape(alt) +
        '" loading="lazy" decoding="async"><span>' + enlarge + '</span></a>'});
      continue;
    }
    const title = line.match(heading);
    if (title) {
      blocks.push({tag:'h' + title[1].length, content:inline(title[2].trim(), routes), tutorial:/^Tutorial\s*[–—-]\s+/i.test(title[2])});
      continue;
    }
    let item = line.match(listItem);
    if (item) {
      const ordered = Boolean(item[1]);
      const start = ordered ? Number(item[1]) : 1;
      const items = [];
      while (item) {
        const parts = [item[2].trim()];
        while (i < lines.length && lines[i].trim() && !isNewBlock(lines[i])) parts.push(lines[i++].trim());
        items.push('<li>' + inline(parts.join(' '), routes) + '</li>');
        item = lines[i]?.match(listItem);
        if (!item || Boolean(item[1]) !== ordered) break;
        i++;
      }
      blocks.push({tag:ordered ? 'ol' : 'ul', start, content:items.join('\n')});
      continue;
    }
    const parts = [line.trim()];
    while (i < lines.length && lines[i].trim() && !isNewBlock(lines[i])) parts.push(lines[i++].trim());
    blocks.push({tag:'p', content:inline(parts.join(' '), routes)});
  }
  return blocks;
}

function guideArticle(source, lang, audience, routes) {
  const [title, intro, ...body] = markdownBlocks(source, routes, lang);
  if (title?.tag !== 'h1' || intro?.tag !== 'p' || body[0]?.tag !== 'h2') {
    throw new Error('Expected a title, an introduction and topics in ' + lang + '/' + audience + '.md');
  }
  const topics = [];
  for (const block of body) {
    if (block.tag === 'h2') topics.push({title:block.content, tutorial:block.tutorial, parts:[]});
    else if (block.tag === 'h1') throw new Error('Unexpected second title in ' + lang + '/' + audience + '.md');
    else {
      const start = block.tag === 'ol' && block.start !== 1 ? ' start="' + block.start + '"' : '';
      topics.at(-1).parts.push('<' + block.tag + start + '>' + block.content + '</' + block.tag + '>');
    }
  }
  const download = lang === 'it' ? 'Scarica la guida in Markdown' : 'Download guide as Markdown';
  const topicGroup = 'help-topics-' + lang + '-' + audience;
  const filter = audience === 'people' && topics.some(topic => topic.tutorial) ?
    '<label class="help-tutorial-filter"><input type="checkbox" aria-controls="' + topicGroup + '">' +
    (lang === 'it' ? 'Mostra solo i tutorial' : 'Show tutorials only') + '</label>' : '';
  const article = `<article lang="${lang}" data-help-guide="${audience}" hidden>
<header class="help-header"><h1 tabindex="-1">${title.content}</h1>
<a href="/help/${lang}/${audience}.md" download>${download}</a></header>
<p class="help-intro">${intro.content}</p>
${filter}<div class="help-topics" id="${topicGroup}">
${topics.map((topic, index) => `<details class="help-topic"${topic.tutorial ? ' data-tutorial' : ''}${index === 0 ? ' open' : ''}><summary><h2>${topic.title}</h2></summary>
<div class="help-topic-body">${topic.parts.join('\n')}</div></details>`).join('\n')}
</div></article>`;
  return {article, images:body.filter(block => block.image).map(block => block.image)};
}

export async function buildAdminHelp(staging, guideRoot) {
  const indexFile = join(staging, 'index.html');
  const index = await readFile(indexFile, 'utf8');
  const parts = index.split(marker);
  if (parts.length !== 2) throw new Error('Expected exactly one ' + marker + ' in the admin index');

  // Versions opens from the CMS. The other available destinations are sidebar links.
  const routes = new Set(['#versions']);
  for (const [anchor] of index.matchAll(/<a\b[^>]*>/gi)) {
    const href = anchor.match(/\shref="(#[a-z][a-z0-9-]*)"/)?.[1];
    if (href && anchor.includes('data-section="' + href.slice(1) + '"')) routes.add(href);
  }
  const guides = await Promise.all(['en','it'].flatMap(lang => ['people','agents'].map(async audience => {
    const file = audience + '.md';
    const bytes = await readFile(join(guideRoot, lang, file));
    return {lang, file, bytes, ...guideArticle(bytes.toString('utf8'), lang, audience, routes)};
  })));
  const images = new Set(guides.flatMap(guide => guide.images));
  if (images.size) {
    const source = join(await realpath(guideRoot), 'images');
    const target = join(staging, 'help', 'images');
    await mkdir(target, {recursive:true});
    await Promise.all([...images].map(async file => {
      const path = join(source, file);
      if (await realpath(path) !== path) throw new Error('Expected a local help image: ' + file);
      await copyFile(path, join(target, file));
    }));
  }
  await Promise.all(guides.map(async ({lang, file, bytes}) => {
    const folder = join(staging, 'help', lang);
    await mkdir(folder, {recursive:true});
    await writeFile(join(folder, file), bytes);
  }));
  await writeFile(indexFile, parts[0] + guides.map(guide => guide.article).join('\n') + parts[1]);
}
