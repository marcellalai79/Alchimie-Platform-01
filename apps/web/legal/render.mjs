import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { html } from '../../../scripts/hosting/cms-pages.mjs';
import { resolveSiteSettings } from '../../../supabase/functions/_shared/site-settings.mjs';
import { legalSections, renderLegalSection } from '../../../supabase/functions/_shared/legal-content.mjs';

const editions = [
  { lang: 'en', path: '/legal/' },
  { lang: 'it', path: '/legal/it/' },
];

export async function buildLegal(directory, document, originals, settings = resolveSiteSettings()) {
  const alternates = editions.map(({ lang, path }) =>
    `<link rel="alternate" hreflang="${lang}" href="https://alchimiejourney.com${path}">`).join('\n');
  for (const { lang, path } of editions) {
    const locale = document[lang];
    const title = html(locale.title);
    const body = legalSections.map(id => renderLegalSection(locale,id,originals[lang][id])).join('\n');
    const links = legalSections.map(id => `<a href="#${id}">${html(locale.sections[id].title)}</a>`).join('\n');
    const markup = `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · ${html(settings.shared['brand.name'])}</title>
${alternates}
<link rel="icon" href="/assets/icon-192.png">
<link rel="stylesheet" href="/legal/legal.css">
<script>
  const url = new URL(location.href);
  const requested = url.searchParams.get('lang');
  if ((requested === 'it' || requested === 'en') && requested !== document.documentElement.lang) {
    url.pathname = requested === 'it' ? '/legal/it/' : '/legal/';
    location.replace(url.href);
  }
</script>
</head>
<body>
<!-- alchimie-site-nav:legal -->
<main class="legal">
  <h1>${title}</h1>
  <nav class="contents" aria-label="${html(settings[lang]['nav.legalContents'])}">${links}</nav>
  ${body}
</main>
</body>
</html>
`;
    const target = join(directory, path);
    await mkdir(target, { recursive: true });
    await writeFile(join(target, 'index.html'), markup);
  }
}
