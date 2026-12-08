// The public header, catalogue cards and individual entries use published records only.
(() => {
  async function rows(rpc, body, columns = '') {
    const config = window.AlchimieConfig || {};
    if (!config.supabaseUrl || !config.supabaseKey) throw new Error('Catalogue unavailable');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const endpoint = config.supabaseUrl + '/rest/v1/rpc/' + rpc + (columns ? '?select=' + columns : '');
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { apikey: config.supabaseKey, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response.ok) throw new Error('Catalogue unavailable');
      const items = await response.json();
      if (!Array.isArray(items)) throw new Error('Invalid catalogue response');
      return items;
    } finally {
      clearTimeout(timeout);
    }
  }

  window.AlchimieCatalog = {
    available() {
      return this.availability ??= rows('list_published_catalogue', {page_offset:0, page_size:1}, 'id')
        .then(items => items.length > 0);
    },
    list(offset, size) {
      return rows('list_published_catalogue', {page_offset:offset, page_size:size}, 'id,name,location_en,location_it,image_url,entry_kind');
    },
    async intro() {
      const items = await rows('get_published_catalogue_intro', {});
      return items[0] ?? null;
    },
    async get(id) {
      const items = await rows('get_published_catalogue_item', {item_id:id});
      return items[0] ?? null;
    },
  };
})();
