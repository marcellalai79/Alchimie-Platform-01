import { html } from '../../../scripts/hosting/cms-pages.mjs';

// The catalogue uses language query parameters on one static route. Its
// initial HTML is English, with instructions in both languages without JS.
export function localizeCatalogueHtml(markup, settings) {
  const en = settings.en;
  return markup
    .replace(/<title>[^<]*<\/title>/, () => '<title>' + html(en['catalog.title'] + ' · ' + settings.shared['brand.name']) + '</title>')
    .replace(/<meta name="description" content="[^"]*">/, () => '<meta name="description" content="' + html(en['catalog.intro']) + '">')
    .replace(/(data-copy="(title|offers)"[^>]*>)[^<]*/g, (_, tag, key) => tag + html(en['catalog.'+key]))
    .replace(/<noscript><p>[^<]*<\/p><\/noscript>/, () => '<noscript><p><span lang="en">' + html(en['catalog.noScript']) +
      '</span> / <span lang="it">' + html(settings.it['catalog.noScript']) + '</span></p></noscript>');
}
