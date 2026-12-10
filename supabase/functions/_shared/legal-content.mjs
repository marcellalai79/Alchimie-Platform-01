import { plainText, richHtml } from './rich-text.mjs';

export const legalSections = ['terms','privacy','cookies'];
export const consentKeys = ['title','about','details','accept','reject','continueWithout','close','granted','denied','unavailable'];
const escape = text => String(text ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

export function legalDocumentIssue(document) {
  function valid(value, limit) {
    return typeof value === 'string' && value.trim() && [...value].length <= limit;
  }
  for (const lang of ['en','it']) {
    const locale = document?.[lang];
    if (!valid(locale?.title,200)) return {lang,group:'page',key:'title'};
    for (const key of legalSections) {
      const section = locale.sections?.[key];
      if (!valid(section?.title,200)) return {lang,group:'sections',key,field:'title'};
      if (!valid(section.body,30000) || !plainText(section.body).trim()) return {lang,group:'sections',key,field:'body'};
    }
    for (const key of [...legalSections,'preferences']) {
      if (!valid(locale.footer?.[key],120)) return {lang,group:'footer',key};
    }
    for (const key of consentKeys) {
      const limit = ['about','unavailable'].includes(key) ? 1000 : 200;
      if (!valid(locale.consent?.[key],limit)) return {lang,group:'consent',key};
    }
  }
  return null;
}

function preferencesControls(locale) {
  return '<button type="button" class="brand-button brand-button--secondary" data-analytics-preferences>' +
    escape(locale.footer.preferences) + '</button>\n<p data-analytics-unavailable>' + escape(locale.consent.unavailable) + '</p>';
}

// The published renderer can keep the trusted source's definition list and inline code when
// only its labels change. Edited rich text is emitted by the same safe renderer as the CMS.
export function renderLegalSection(locale, id, original) {
  if (!legalSections.includes(id)) throw new TypeError('Unknown legal section');
  const section = locale.sections[id];
  let body;
  if (original && original.body === section.body) {
    body = original.markup;
  } else {
    body = richHtml(section.body);
    if (id === 'terms') {
      // Preserve the long-lived #operator link even if the corresponding heading was removed.
      body = /<h3[ >]/.test(body) ? body.replace(/<h3(?=[ >])/,'<h3 id="operator"') : '<span id="operator"></span>' + body;
    }
  }
  if (id === 'cookies') {
    const controls = preferencesControls(locale);
    if (body.includes('<!-- cookie preferences -->')) body = body.replace('<!-- cookie preferences -->', () => controls);
    else if (body.includes('</p>')) body = body.replace('</p>', () => '</p>\n' + controls);
    else body += '\n' + controls;
  }
  return '<section aria-labelledby="' + id + '">\n  <h2 id="' + id + '">' + escape(section.title) + '</h2>\n' + body + '\n</section>';
}
