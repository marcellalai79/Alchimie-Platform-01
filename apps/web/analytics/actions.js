// The same links are available in the initial HTML and after the DC runtime mounts.
(() => {
  const links = [
    ['a[data-entry-action="hero-offers"]', 'offers_click'],
    ['a[data-entry-action^="offer-"], a[data-offer-details], #first-view .template-note article > h3 > a[href^="/offers/"]', 'offer_details_click'],
    ['a[data-book-action="buy"]', 'book_amazon_click'],
    ['a[data-book-action="retreat"]', 'book_retreat_click'],
    ['.alc-story-title a', 'journal_article_click'],
    ['article .prose footer .cms-prose a', 'journal_cta_click'],
    ['.offers-listing a[href$="#conversation"], .founder-links a[href$="#conversation"]', 'consultation_click'],
  ];

  function trackClick(event) {
    if (event.defaultPrevented) return;
    const control = event.target.closest?.('a[href], summary');
    if (!control) return;
    if (control.matches('.offer-details:not([open]) > summary') && event.type === 'click') {
      window.AlchimieAnalytics?.track('offer_details_click');
      return;
    }
    const action = links.find(([selector]) => control.matches(selector));
    const analytics = window.AlchimieAnalytics;
    if (!action || !analytics) return;
    const name = action[1];
    const href = control.href;
    // Let the tag send the click before unloading the document. Modified clicks
    // and new tabs retain the native link behavior and leave this document alive.
    const sameDocumentFragment = control.hash && control.pathname === location.pathname &&
      control.search === location.search && control.origin === location.origin;
    const leavesDocument = event.type === 'click' && event.button === 0 && !sameDocumentFragment &&
      !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey &&
      (!control.target || control.target === '_self') && !control.hasAttribute('download') &&
      ['https:', 'http:'].includes(control.protocol);
    if (leavesDocument && analytics.trackNavigation?.(name, () => location.assign(href))) {
      event.preventDefault();
    } else {
      analytics.track(name);
    }
  }

  document.addEventListener('click', trackClick);
  document.addEventListener('auxclick', event => {
    if (event.button === 1) trackClick(event);
  });
})();
