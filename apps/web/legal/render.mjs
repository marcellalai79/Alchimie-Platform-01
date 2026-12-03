import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const editions = [
  { lang: 'en', path: '/legal/', title: 'Legal information', navigation: 'On this page', sections: ['Using Alchimie', 'Privacy notice', 'Cookies and browser storage'] },
  { lang: 'it', path: '/legal/it/', title: 'Note legali', navigation: 'In questa pagina', sections: ['Usare Alchimie', 'Informativa privacy', 'Cookie e memoria del browser'] },
];
const anchors = ['terms', 'privacy', 'cookies'];

export async function buildLegal(directory) {
  const alternates = editions.map(({ lang, path }) =>
    `<link rel="alternate" hreflang="${lang}" href="https://alchimiejourney.com${path}">`).join('\n');
  for (const { lang, path, title, navigation, sections } of editions) {
    const body = await readFile(new URL(`./${lang}.html`, import.meta.url), 'utf8');
    const links = anchors.map((id, i) => `<a href="#${id}">${sections[i]}</a>`).join('\n');
    const markup = `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Alchimie</title>
${alternates}
<link rel="icon" href="/assets/icon-192.png">
<link rel="stylesheet" href="/assets/fonts/editorial.css">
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
  <nav class="contents" aria-label="${navigation}">${links}</nav>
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
