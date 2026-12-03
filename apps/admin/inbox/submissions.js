import { element } from '../dom.js';

export function submissionRow(row, t, dateText) {
  const details = element('details', undefined, 'record');
  details.dataset.key = row.request_id;
  const summary = element('summary');
  summary.append(element('span', row.name || row.email, 'record-title'));
  summary.append(element('span', [t(row.source), dateText(row.created_at)].filter(Boolean).join(' · '), 'meta summary-meta'));
  const info = element('dl', undefined, 'details');
  const offer = Object.values(window.AlchimieOffers || {}).find(entry => entry.id === row.offer_id);
  const fields = [
    ['source', t(row.source)], ['received', dateText(row.created_at)], ['name', row.name],
    ['email', row.email], ['phone', row.phone], ['offer', offer?.title || row.offer_id],
    ['edition', row.edition_id], ['season', row.season], ['party', row.party_size], ['message', row.message],
    ['requestLanguage', { en: t('english'), it: t('italian') }[row.lang] || row.lang],
    ['consent', row.consent == null ? null : t(row.consent ? 'yes' : 'no')], ['requestId', row.request_id]
  ];
  for (const [label, value] of fields) {
    if (value != null && value !== '') info.append(element('dt', t(label)), element('dd', value));
  }
  details.append(summary, info);
  return details;
}
