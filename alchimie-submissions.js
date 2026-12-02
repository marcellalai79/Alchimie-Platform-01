// The recipient must return a successful HTTP status only after accepting the submission.
window.AlchimieSubmissions = {
  async submit(endpoint, fields) {
    const email = (fields.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'emailErr';
    if (!endpoint || !endpoint.trim()) return 'deliveryErr';

    const record = { ...fields, email, date: new Date().toISOString() };
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(record),
        signal: controller.signal,
      });
      if (!response.ok) return 'deliveryErr';
    } catch {
      return 'deliveryErr';
    } finally {
      clearTimeout(timeout);
    }

    // Keep independent submissions apart from the legacy contact list keyed by email.
    try {
      const submissions = JSON.parse(localStorage.getItem('alchimie-submissions') || '[]');
      submissions.push(record);
      localStorage.setItem('alchimie-submissions', JSON.stringify(submissions));
    } catch {
      // Local storage is optional. The recipient has already accepted the request.
    }
    return null;
  },
};
