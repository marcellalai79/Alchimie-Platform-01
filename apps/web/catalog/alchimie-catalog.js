// Only the public projection of approved stays is available through this RPC.
window.AlchimieCatalog = {
  available() {
    // The global header and the homepage footer share this check for this page view.
    return this.availability ??= this.list(0, 1).then(items => items.length > 0);
  },
  async list(offset, size) {
    const config = window.AlchimieConfig || {};
    if (!config.supabaseUrl || !config.supabaseKey) throw new Error('Catalogue unavailable');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(config.supabaseUrl + '/rest/v1/rpc/list_published_catalogue', {
        method: 'POST',
        headers: { apikey: config.supabaseKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ page_offset: offset, page_size: size }),
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response.ok) throw new Error('Catalogue unavailable');
      const places = await response.json();
      if (!Array.isArray(places)) throw new Error('Invalid catalogue response');
      return places;
    } finally {
      clearTimeout(timeout);
    }
  },
};
