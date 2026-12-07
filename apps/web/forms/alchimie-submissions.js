// Only these categories can leave the forms for audience measurement.
const submissionEvents = new Map([
  ['Enquiry', 'offer_request_submitted'],
  ['Waiting list', 'offer_waitlist_submitted'],
  ['Consultation', 'consultation_submitted'],
  ['Newsletter', 'newsletter_subscribed'],
]);

function deliveryFor(attempt, signature, needsId) {
  if (attempt.signature !== signature) {
    attempt.signature = signature;
    attempt.delivery = { requestId: needsId ? crypto.randomUUID() : null };
  }
  return attempt.delivery;
}

function finishDelivery(attempt, delivery) {
  if (attempt.delivery === delivery) {
    delete attempt.signature;
    delete attempt.delivery;
  }
}

async function postJson(url, headers, payload) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    return await fetch(url, {
      method: 'POST', headers, body: JSON.stringify(payload),
      signal: controller.signal, redirect: 'error', cache: 'no-store',
    });
  } finally {
    clearTimeout(timeout);
  }
}

function moduleRpc(name, payload) {
  const { supabaseUrl, supabaseKey } = window.AlchimieConfig || {};
  if (!supabaseUrl || !supabaseKey) throw new Error('Missing form connection');
  return postJson(supabaseUrl + '/rest/v1/rpc/' + name, { 'Content-Type': 'application/json', apikey: supabaseKey }, payload);
}

// A custom recipient takes precedence over the Supabase project configured at build time.
window.AlchimieSubmissions = {
  async loadModule(key) {
    const response = await moduleRpc('public_request_module', { module_key: key });
    if (!response.ok) throw new Error('Could not load form');
    if (response.status === 204) return null;
    return response.json();
  },

  async submitModule(fields, attempt = {}) {
    const email = fields.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return 'emailErr';
    if (fields.consent !== true) return 'consentErr';
    const { moduleKey, moduleRevision, lang, answers } = fields;
    const record = { moduleKey, moduleRevision, lang, email, consent: true, answers };
    const name = fields.name?.trim();
    if (name) record.name = name;
    const delivery = deliveryFor(attempt, JSON.stringify(record), true);
    try {
      const response = await moduleRpc('submit_module_request', { entry: { ...record, requestId: delivery.requestId } });
      if (!response.ok) {
        if (response.status === 409) return 'changed';
        if (response.status === 400) {
          const error = await response.json();
          if (error.code === '22023' && error.message === 'Module unavailable') return 'unavailable';
        }
        return 'deliveryErr';
      }
    } catch { return 'deliveryErr'; }
    finishDelivery(attempt, delivery);
    return null;
  },

  async submit(endpoint, fields, attempt = {}) {
    const email = (fields.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'emailErr';

    const config = window.AlchimieConfig || {};
    const customEndpoint = (endpoint || '').trim();
    if (!customEndpoint && !(config.supabaseUrl && config.supabaseKey)) return 'deliveryErr';

    const record = { ...fields, email };
    // Overlapping retries share the request ID and report acceptance only once.
    const delivery = deliveryFor(attempt, JSON.stringify([customEndpoint, record]), !customEndpoint);
    const headers = { 'Content-Type': 'application/json' };
    let url = customEndpoint;
    let payload;
    if (customEndpoint) {
      payload = { ...record, date: new Date().toISOString() };
    } else {
      url = config.supabaseUrl + '/rest/v1/rpc/submit_enquiry';
      headers.apikey = config.supabaseKey;
      payload = { submission: { ...record, requestId: delivery.requestId } };
    }

    try {
      const response = await postJson(url, headers, payload);
      if (!response.ok) return 'deliveryErr';
    } catch {
      return 'deliveryErr';
    }

    if (delivery.accepted) return null;
    delivery.accepted = true;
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
    finishDelivery(attempt, delivery);
    try {
      const eventName = submissionEvents.get(record.source);
      if (eventName) window.AlchimieAnalytics?.track(eventName);
    } catch {
      // Analytics is optional. The server already accepted the submission.
    }
    return null;
  },
};
