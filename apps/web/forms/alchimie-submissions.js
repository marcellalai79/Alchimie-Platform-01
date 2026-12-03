// A custom recipient takes precedence over the Supabase project configured at build time.
window.AlchimieSubmissions = {
  async submit(endpoint, fields, attempt = {}) {
    const email = (fields.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'emailErr';

    const config = window.AlchimieConfig || {};
    const customEndpoint = (endpoint || '').trim();
    if (!customEndpoint && !(config.supabaseUrl && config.supabaseKey)) return 'deliveryErr';

    const record = { ...fields, email };
    const headers = { 'Content-Type': 'application/json' };
    let url = customEndpoint;
    let payload;
    if (customEndpoint) {
      payload = { ...record, date: new Date().toISOString() };
    } else {
      url = config.supabaseUrl + '/rest/v1/rpc/submit_enquiry';
      headers.apikey = config.supabaseKey;
      // A retry after a lost response must refer to the same database entry.
      const signature = JSON.stringify(record);
      if (attempt.signature !== signature) {
        attempt.requestId = crypto.randomUUID();
        attempt.signature = signature;
      }
      payload = { submission: { ...record, requestId: attempt.requestId } };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(url, {
        method: 'POST', headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
        redirect: 'error',
      });
      if (!response.ok) return 'deliveryErr';
    } catch {
      return 'deliveryErr';
    } finally {
      clearTimeout(timeout);
    }

    if (customEndpoint) {
      // Preserve the local submission history for existing custom recipients.
      try {
        const submissions = JSON.parse(localStorage.getItem('alchimie-submissions') || '[]');
        submissions.push(payload);
        localStorage.setItem('alchimie-submissions', JSON.stringify(submissions));
      } catch {
        // The recipient already accepted the request.
      }
    }
    delete attempt.signature;
    delete attempt.requestId;
    return null;
  },
};
