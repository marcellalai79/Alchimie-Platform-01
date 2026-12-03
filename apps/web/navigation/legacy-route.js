(() => {
  const url = new URL(location.href);
  const path = document.body.dataset.destination;
  const section = url.searchParams.get('section');
  url.pathname = path;
  if (path === '/' && (section === 'home' || section === 'journal')) {
    url.pathname = section === 'journal' ? '/journal/' : '/';
    url.searchParams.delete('section');
  }
  location.replace(url.href);
})();
