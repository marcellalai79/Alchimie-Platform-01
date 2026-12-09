import { element as el } from '../dom.js';
import { publicMedia } from '../api.js';
import { canonicalJson, contentDigest } from './book-revision.mjs';

const releaseUrl = new URL('/media-release.json', publicMedia);
const messages = {
  en: {
    maintenance: 'The book page is hidden while the site is under maintenance.',
    withdrawn: 'Withdrawn. The public page is removed when Hosting syncs.',
    unsaved: 'Changes have not been saved.',
    draft: 'Draft saved. Publish this edition to update the website.',
    checking: 'Checking the edition on the website…',
    pending: 'Publication pending. Checks are scheduled every 30 minutes and may be delayed.',
    visible: 'Visible on the website.',
    unknown: 'The website status is unavailable. It will be checked again automatically.',
    open: 'Open the book page'
  },
  it: {
    maintenance: 'La pagina del libro è nascosta durante la manutenzione del sito.',
    withdrawn: 'Pagina ritirata. Hosting la rimuove alla sincronizzazione.',
    unsaved: 'Modifiche da salvare.',
    draft: 'Bozza salvata. Pubblica questa edizione per aggiornare il sito.',
    checking: 'Verifica dell’edizione sul sito in corso…',
    pending: 'In attesa di pubblicazione. Le verifiche sono programmate ogni 30 minuti e possono subire ritardi.',
    visible: 'Visibile sul sito.',
    unknown: 'Lo stato del sito non è disponibile. La verifica verrà ripetuta automaticamente.',
    open: 'Apri la pagina del libro'
  }
};

async function siteStatus(version, revision, signal) {
  const response = await fetch(releaseUrl, {
    credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer', signal
  });
  if (!response.ok) return 'unknown';
  const release = await response.json();
  if (release?.maintenance === true) return 'maintenance';
  const liveVersion = release?.cmsVersions?.['book/book'];
  if (Number.isSafeInteger(liveVersion) && Number.isSafeInteger(version)) {
    return liveVersion === version ? 'visible' : 'pending';
  }
  if (typeof release?.bookRevision !== 'string' || !/^[a-f0-9]{64}$/.test(release.bookRevision)) return 'unknown';
  return release.bookRevision === revision ? 'visible' : 'pending';
}

export function createBookPublicationStatus() {
  let stop = () => {};

  function view(row, uiLanguage, contentLanguage, unsaved = false) {
    stop();
    const copy = messages[uiLanguage];
    const panel = el('div', undefined, 'meta');
    panel.setAttribute('data-book-publication', '');
    const message = el('span');
    message.setAttribute('role', 'status');
    panel.append(message);
    if (globalThis.window?.AlchimieConfig?.siteMaintenance) {
      message.textContent = unsaved ? copy.unsaved + ' ' + copy.maintenance : copy.maintenance;
      return panel;
    }
    if (row.published?.withdrawn) { message.textContent = copy.withdrawn; return panel; }
    if (unsaved || !row.published || canonicalJson(row.draft) !== canonicalJson(row.published)) {
      message.textContent = unsaved ? copy.unsaved : copy.draft;
      return panel;
    }

    message.textContent = copy.checking;
    const link = el('a', copy.open, 'brand-link');
    const page = new URL('/book/', releaseUrl);
    page.searchParams.set('lang', contentLanguage);
    link.href = page.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.hidden = true;
    panel.append(' ', link);

    let active = true;
    let nextCheck, request, revision;
    stop = () => {
      active = false;
      clearTimeout(nextCheck);
      request?.abort();
    };

    async function check() {
      if (!active || !panel.isConnected || panel.closest('[hidden]')) return;
      if (!document.hidden) {
        request = new AbortController();
        const timeout = setTimeout(() => request.abort(), 15000);
        let state = 'unknown';
        try {
          revision ??= await contentDigest(row.published);
          if (active) state = await siteStatus(row.publication_version, revision, request.signal);
        } catch {
          // A failed request or an older release cannot confirm which edition is live.
        } finally {
          clearTimeout(timeout);
        }
        if (!active) return;
        if (message.textContent !== copy[state]) message.textContent = copy[state];
        link.hidden = state !== 'visible';
      }
      nextCheck = setTimeout(check, 60000);
    }
    // The caller attaches the returned status to the current editor synchronously.
    queueMicrotask(check);
    return panel;
  }

  return { view, stop: () => stop() };
}
