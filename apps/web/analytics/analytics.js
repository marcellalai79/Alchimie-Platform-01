(() => {
  const measurementId = document.currentScript?.dataset.measurementId;
  if (!/^G-[A-Z0-9]+$/.test(measurementId || '') || window.AlchimieAnalytics) return;

  const origin = 'https://alchimiejourney.com';
  const production = location.origin === origin;
  const preferenceKey = 'alchimie-analytics-preference-v1';
  const cookieSeconds = 180 * 24 * 60 * 60;
  const allowedEvents = new Set([
    'offers_click', 'offer_details_click', 'offer_request_open', 'offer_waitlist_open',
    'offer_request_submitted', 'offer_waitlist_submitted', 'consultation_click',
    'consultation_submitted', 'newsletter_subscribed', 'book_amazon_click',
    'book_retreat_click', 'journal_article_click', 'journal_cta_click'
  ]);
  const pageTitles = {
    home: 'Home', offers: 'Alchimie Offers', journal: 'Journal', article: 'Journal article',
    book: 'The book', catalog: 'Catalogue', legal: 'Legal information', page: 'Alchimie'
  };
  const copy = {
    en: {
      title: 'Analytics cookies',
      about: 'May we use Google Analytics to understand how people use Alchimie? You can change your choice in Cookie preferences at the foot of any page.',
      details: 'Cookie notice', accept: 'Accept', reject: 'Reject',
      continueWithout: 'Continue without analytics', close: 'Close preferences',
      granted: 'Analytics cookies are on.', denied: 'Analytics cookies are off.'
    },
    it: {
      title: 'Cookie di analisi',
      about: 'Possiamo usare Google Analytics per capire come viene usato il sito? Puoi cambiare la tua scelta da Preferenze cookie in fondo a ogni pagina.',
      details: 'Informativa sui cookie', accept: 'Accetta', reject: 'Rifiuta',
      continueWithout: 'Continua senza cookie di analisi', close: 'Chiudi preferenze',
      granted: 'I cookie di analisi sono attivi.', denied: 'I cookie di analisi sono disattivati.'
    }
  };
  let choice;
  let inMemoryOnly = false;
  let expiryTimer;
  let frame;
  let tagReady = false;
  let pending = [];
  let pageViewSent = false;
  let opener;

  function language() {
    return document.documentElement.lang === 'it' ? 'it' : 'en';
  }

  function startTag() {
    if (!production || frame) return;
    const element = document.createElement('iframe');
    frame = element;
    element.tabIndex = -1;
    element.setAttribute('aria-hidden', 'true');
    element.setAttribute('data-analytics-frame', '');
    element.referrerPolicy = 'no-referrer';
    element.addEventListener('load', () => {
      if (frame !== element || choice?.status !== 'granted' || choice.until <= Date.now()) return;
      const target = element.contentWindow;
      if (typeof target?.startAnalytics !== 'function') return;
      const canonical = document.querySelector('link[rel="canonical"]')?.href || '';
      // Only a published canonical path is eligible. Queries, fragments and visitor input stay local.
      const canonicalPath = canonical.startsWith(origin + '/') ? canonical.slice(origin.length) : '';
      const validPath = /^\/(?:offers\/|book\/|catalog\/|legal\/(?:it\/)?|journal\/(?:(?:en|it)\/[a-z0-9-]+\/)?|p\/(?:en|it)\/[a-z0-9-]+\/)?$/.test(canonicalPath);
      const section = document.querySelector('.site-header')?.dataset.section;
      const title = Object.hasOwn(pageTitles, section) ? pageTitles[section] : 'Alchimie';
      target.startAnalytics(measurementId, origin + (validPath ? canonicalPath : '/'), title, language(), cookieSeconds);
      tagReady = true;
      if (!pageViewSent) {
        target.gtag('event', 'page_view');
        pageViewSent = true;
      }
      for (const [event, callback] of pending) target.sendAnalyticsEvent(event, callback);
      pending = [];
    }, { once: true });
    element.src = '/analytics/frame.html';
    document.body.append(element);
  }

  function stopTag() {
    if (frame) {
      if (frame.contentWindow) frame.contentWindow['ga-disable-' + measurementId] = true;
      frame.remove();
      frame = null;
    }
    tagReady = false;
    pending = [];
    if (!production) return;
    for (const name of ['_ga', '_ga_' + measurementId.slice(2)]) {
      const expired = name + '=; Path=/; Max-Age=0; Secure; SameSite=Lax';
      document.cookie = expired;
      document.cookie = expired + '; Domain=alchimiejourney.com';
    }
  }

  const panel = document.createElement('dialog');
  panel.className = 'analytics-panel';
  panel.id = 'analytics-preferences';
  panel.setAttribute('aria-labelledby', 'analytics-heading');
  panel.innerHTML = '<h2 id="analytics-heading" tabindex="-1"></h2><button class="analytics-close" type="button" data-close-preferences></button>' +
    '<p><span></span> <a class="brand-link"></a></p>' +
    '<p class="analytics-status"></p><div class="analytics-actions">' +
    '<button type="button" class="brand-button brand-button--secondary" data-choice="denied"></button>' +
    '<button type="button" class="brand-button brand-button--secondary" data-choice="granted"></button></div>';
  document.body.prepend(panel);
  document.documentElement.classList.add('analytics-ready');

  function translate() {
    const lang = language();
    const labels = copy[lang];
    panel.lang = lang;
    panel.querySelector('h2').textContent = labels.title;
    const close = panel.querySelector('[data-close-preferences]');
    close.title = choice ? labels.close : labels.continueWithout;
    close.setAttribute('aria-label', close.title);
    panel.querySelector('p span').textContent = labels.about;
    const legal = panel.querySelector('a');
    legal.textContent = labels.details;
    legal.href = (lang === 'it' ? '/legal/it/' : '/legal/') + '?lang=' + lang + '#cookies';
    const status = panel.querySelector('.analytics-status');
    status.hidden = !choice;
    status.textContent = choice ? labels[choice.status] : '';
    panel.querySelector('[data-choice="granted"]').textContent = labels.accept;
    panel.querySelector('[data-choice="denied"]').textContent = labels.reject;
  }

  function readPreference() {
    if (inMemoryOnly) return choice;
    try { return JSON.parse(localStorage.getItem(preferenceKey)); }
    catch { return null; }
  }

  function closePanel() {
    if (panel.open) panel.close();
    panel.hidden = true;
    opener?.focus();
    opener = null;
  }

  function restore() {
    clearTimeout(expiryTimer);
    const saved = readPreference();
    const remaining = saved?.until - Date.now();
    choice = saved && ['granted', 'denied'].includes(saved.status) && Number.isFinite(saved.until) &&
      remaining > 0 && remaining <= cookieSeconds * 1000 ? saved : null;
    if (choice?.status === 'granted') startTag();
    else stopTag();
    translate();
    if (choice) closePanel();
    else {
      // The first notice belongs in the tab order without taking focus from the page.
      panel.hidden = false;
      panel.open = true;
    }
    if (choice) expiryTimer = setTimeout(restore, Math.min(remaining, 2147483647));
  }

  function canTrack(event) {
    if (choice && choice.until <= Date.now()) restore();
    return production && choice?.status === 'granted' && allowedEvents.has(event);
  }

  function send(event, callback) {
    if (tagReady) frame.contentWindow.sendAnalyticsEvent(event, callback);
    else pending.push([event, callback]);
  }

  function track(event) {
    if (canTrack(event)) send(event);
  }

  function trackNavigation(event, resume) {
    if (typeof resume !== 'function' || !canTrack(event)) return false;
    let finished = false;
    function finish() {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resume();
    }
    // Navigation still works when an extension or a slow connection blocks Google.
    const timer = setTimeout(finish, 750);
    send(event, finish);
    return true;
  }

  function saveChoice(status) {
    choice = { status, until: Date.now() + cookieSeconds * 1000 };
    try {
      localStorage.setItem(preferenceKey, JSON.stringify(choice));
      inMemoryOnly = false;
    } catch {
      inMemoryOnly = true;
      // Even at quota, removing a former grant can keep it from restarting the tag on reload.
      if (status === 'denied') {
        try { localStorage.removeItem(preferenceKey); } catch { /* Storage is unavailable. */ }
      }
    }
    restore();
  }

  function dismiss() {
    if (choice) closePanel();
    else saveChoice('denied');
  }

  panel.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.choice) saveChoice(button.dataset.choice);
    else dismiss();
  });
  document.addEventListener('click', event => {
    const trigger = event.target.closest?.('[data-analytics-preferences]');
    if (!trigger) return;
    opener = trigger;
    if (panel.open) panel.close();
    panel.hidden = false;
    panel.showModal();
    panel.querySelector('h2').focus({ preventScroll: true });
  });
  panel.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    dismiss();
  });
  panel.addEventListener('cancel', event => {
    event.preventDefault();
    dismiss();
  });
  new MutationObserver(translate).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  window.addEventListener('storage', event => {
    if (event.key !== preferenceKey && event.key !== null) return;
    inMemoryOnly = false;
    restore();
  });
  window.addEventListener('pageshow', event => { if (event.persisted) restore(); });
  window.AlchimieAnalytics = Object.freeze({ track, trackNavigation });
  restore();
})();
