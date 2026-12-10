import { element as el, button, field, select } from '../dom.js';
import { withActionIcon } from '../action-icon.js';
import { rpc } from '../api.js';
import { inboundPages } from '../page-links.mjs';
import { publishedLayout } from './block-state.mjs';

export async function withdrawalImpact(page) {
  const [rows, aliases] = await Promise.all([
    rpc('admin_list_cms_items'), rpc('admin_page_redirect_sources', {page_key:page.item_key})
  ]);
  if (!Array.isArray(rows) || !Array.isArray(aliases)) throw new Error('requestFailed');
  return {rows, aliases};
}

export function reviewWithdrawal({root, page, rows, aliases, t, title, action, dirty, confirm}) {
  const dialog = el('dialog', undefined, 'page-withdrawal');
  dialog.setAttribute('aria-labelledby','withdraw-page-title');
  const heading = el('h2', t('pageWithdrawReview') + ' · ' + title(page)); heading.id = 'withdraw-page-title';
  const list = el('ul');
  if (page.published.showInMenu) list.append(el('li', t('pageMenuAffected')));
  for (const {row,published,draft} of inboundPages(rows, page)) {
    const badge = [published && t('published'), draft && t('draft')].filter(Boolean).join(' / ');
    list.append(el('li', title(row) + ' · ' + badge));
  }
  for (const slug of aliases) list.append(el('li', '/p/en/' + slug + '/ · /p/it/' + slug + '/'));
  const sections = ['home','offers','journal','book'].filter(kind => {
    const row = rows.find(row => row.kind === (kind === 'journal' ? 'home' : kind));
    return publishedLayout(row?.published,kind);
  });
  const options = [['',t('pageNoReplacement')], ...sections.map(key => ['section:' + key,t(key)])];
  for (const row of rows.filter(row => row.kind === 'page' && row.published && row.item_key !== page.item_key)) {
    options.push(['page:' + row.item_key, title({...row,draft:row.published})]);
  }
  const pick = select('replacement', '', options);
  if (aliases.length) { pick.options[0].disabled = true; pick.required = true; }
  const actions = el('div', undefined, 'actions');
  const cancel = button(t('cancel'), () => dialog.close(), 'quiet');
  const archive = action === 'archive';
  const apply = button(t(archive ? 'archivePage' : 'unpublishCms'), () => {
    if (!pick.reportValidity()) return;
    dialog.close(); confirm(pick.value);
  }, 'primary brand-button');
  actions.append(withActionIcon(cancel,'close'), withActionIcon(apply,archive ? 'trash' : 'withdraw'));
  dialog.append(heading);
  if (action === 'archive' && dirty) dialog.append(el('p',t('confirmArchiveEdits')));
  dialog.append(el('p',t('pageAffectedLinks')), list.childElementCount ? list : el('p',t('pageNoKnownLinks'),'hint'),
    field(t('pageReplacement'),pick), actions);
  dialog.addEventListener('close', () => dialog.remove(), {once:true});
  root.append(dialog); dialog.showModal();
  return dialog;
}
