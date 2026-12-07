// Only these categories can leave the forms for audience measurement.
const submissionEvents = new Map([
  ['Enquiry', 'offer_request_submitted'],
  ['Waiting list', 'offer_waitlist_submitted'],
  ['Consultation', 'consultation_submitted'],
  ['Newsletter', 'newsletter_subscribed'],
]);

// A custom recipient takes precedence over the Supabase project configured at build time.
window.AlchimieSubmissions = {
  async submit(endpoint, fields, attempt = {}) {
    const email = (fields.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'emailErr';

    const config = window.AlchimieConfig || {};
    const customEndpoint = (endpoint || '').trim();
    if (!customEndpoint && !(config.supabaseUrl && config.supabaseKey)) return 'deliveryErr';

    const record = { ...fields, email };
    const signature = JSON.stringify([customEndpoint, record]);
    if (attempt.signature !== signature) {
      attempt.signature = signature;
      attempt.delivery = { requestId: customEndpoint ? null : crypto.randomUUID() };
    }
    // Overlapping retries share the request ID and report acceptance only once.
    const delivery = attempt.delivery;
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
    if (attempt.delivery === delivery) {
      delete attempt.signature;
      delete attempt.delivery;
    }
    try {
      const eventName = submissionEvents.get(record.source);
      if (eventName) window.AlchimieAnalytics?.track(eventName);
    } catch {
      // Analytics is optional. The server already accepted the submission.
    }
    return null;
  },
};
