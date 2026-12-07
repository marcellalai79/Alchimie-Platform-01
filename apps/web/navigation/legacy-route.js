(() => {
  const url = new URL(location.href);
  const path = document.body.dataset.destination;
  const section = url.searchParams.get('section');
  const destination = new URL(path, url.origin);
  url.pathname = destination.pathname;
  for (const [key, value] of destination.searchParams) url.searchParams.set(key, value);
  if (path === '/' && (section === 'home' || section === 'journal')) {
    url.pathname = section === 'journal' && !document.body.dataset.journalWithdrawn ? '/journal/' : '/';
    url.searchParams.delete('section');
  }
  location.replace(url.href);
})();
