const mailbox = 'info@alchimiejourney.com';
const unsubscribe = '{{{RESEND_UNSUBSCRIBE_URL}}}';
const uuid = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

class MailIssue extends Error {
  constructor(outcome, code, httpStatus) {
    super(code);
    this.outcome = outcome;
    this.httpStatus = httpStatus;
  }
}

function providerId(object) {
  if (!uuid.test(object?.id)) throw new MailIssue('queued', 'provider_response_invalid');
  return object.id;
}

function resendClient(key, { send = fetch, spacing = 250, checkBudget = () => {} } = {}) {
  let nextCall = 0;
  async function request(method, path, body, extraHeaders = {}, sendStarted = false) {
    // When SQL has already marked the irreversible /send call, finish it
    // using the time reserved for that request and its database checkpoint.
    if (!sendStarted) checkBudget();
    const wait = nextCall - Date.now();
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
    nextCall = Date.now() + spacing;
    let response, result;
    try {
      response = await send('https://api.resend.com' + path, {
        method, redirect: 'error', signal: AbortSignal.timeout(15000),
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', ...extraHeaders },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (response.ok) result = await response.json();
      else await response.body?.cancel();
    } catch {
      throw new MailIssue('queued', 'provider_unavailable');
    }
    if (!response.ok) {
      const status = response.status;
      const retryable = [401, 403, 408, 409, 425, 429].includes(status) || status >= 500;
      throw new MailIssue(retryable ? 'queued' : 'failed', 'provider_http_' + status, status);
    }
    return result;
  }

  async function list(path) {
    const items = [], cursors = new Set();
    let after;
    do {
      const query = new URLSearchParams({ limit: '100' });
      if (after) query.set('after', after);
      const page = await request('GET', path + '?' + query);
      if (!Array.isArray(page?.data) || typeof page.has_more !== 'boolean') {
        throw new MailIssue('queued', 'provider_page_invalid');
      }
      items.push(...page.data);
      if (!page.has_more) break;
      after = providerId(page.data.at(-1));
      if (cursors.has(after)) throw new MailIssue('queued', 'provider_page_repeated');
      cursors.add(after);
    } while (true);
    return items;
  }
  return { request, list, checkBudget };
}

// A deterministic internal name recovers a draft or segment whose creation
// succeeded at Resend just before the worker lost its DB connection.
async function findOrCreate(client, path, payload, check = () => true) {
  const matches = (await client.list(path)).filter(item => item.name === payload.name);
  if (matches.length > 1 || (matches.length && !check(matches[0]))) {
    throw new MailIssue('review', 'provider_object_conflict');
  }
  return providerId(matches[0] || await client.request('POST', path, payload));
}

function contactsByEmail(rows) {
  const contacts = new Map();
  for (const row of rows) {
    providerId(row);
    if (typeof row.email !== 'string' || typeof row.unsubscribed !== 'boolean') {
      throw new MailIssue('queued', 'provider_contact_invalid');
    }
    const email = row.email.toLowerCase();
    if (contacts.has(email)) throw new MailIssue('review', 'provider_duplicate_contact');
    contacts.set(email, row);
  }
  return contacts;
}

async function addSubscriber(client, email, segmentId) {
  let contact;
  try {
    contact = await client.request('GET', '/contacts/' + encodeURIComponent(email));
  } catch (issue) {
    if (issue.httpStatus !== 404) throw issue;
    // Create only after a negative lookup. Never write unsubscribed:false or
    // update a contact globally. Resend keeps existing opt-outs authoritative.
    await client.request('POST', '/contacts', { email, segments: [{ id: segmentId }] });
    return true;
  }
  const id = providerId(contact);
  if (contact.email?.toLowerCase() !== email || typeof contact.unsubscribed !== 'boolean') {
    throw new MailIssue('queued', 'provider_contact_invalid');
  }
  if (contact.unsubscribed) return false;
  await client.request('POST', '/contacts/' + id + '/segments/' + segmentId);
  return true;
}

async function syncSegment(client, segmentId, eligible, suppressed, markSuppressed, heartbeat) {
  const path = '/segments/' + segmentId + '/contacts';
  const members = contactsByEmail(await client.list(path));
  for (const [email, contact] of members) {
    await heartbeat();
    if (!eligible.has(email)) {
      // Only remove membership of this private segment. The contact may
      // belong to another list or have a global opt-out that must survive.
      await client.request('DELETE', '/contacts/' + contact.id + '/segments/' + segmentId);
    } else if (contact.unsubscribed) suppressed.add(email);
  }
  for (const email of eligible) {
    await heartbeat();
    if (members.has(email) || suppressed.has(email)) continue;
    if (!await addSubscriber(client, email, segmentId)) {
      // A missing opted-out contact never joins the segment. Remember this
      // for this campaign so a resumed large list can move past it.
      await markSuppressed(email);
      suppressed.add(email);
    }
  }
}

async function verifySegment(client, segmentId, eligible, suppressed) {
  const actual = contactsByEmail(await client.list('/segments/' + segmentId + '/contacts'));
  let active = 0;
  for (const [email, contact] of actual) {
    if (!eligible.has(email)) throw new MailIssue('queued', 'segment_changed');
    if (!contact.unsubscribed) active++;
  }
  for (const email of eligible) {
    if (!actual.has(email) && !suppressed.has(email)) throw new MailIssue('queued', 'segment_changed');
  }
  if (!active) throw new MailIssue('failed', 'no_subscribers');
}

function draftPayload(job, segmentId) {
  const label = 'Unsubscribe / Annulla iscrizione';
  const safeBody = job.body.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return {
    segment_id: segmentId, name: 'Alchimie campaign ' + job.id,
    from: mailbox, reply_to: mailbox, subject: job.subject,
    text: job.body + '\n\n' + label + ': ' + unsubscribe,
    html: '<p>' + safeBody.replace(/\r?\n/g, '<br>') + '</p><p><a href="' + unsubscribe + '">' + label + '</a></p>',
  };
}

export { MailIssue, mailbox, providerId, resendClient, findOrCreate, syncSegment, verifySegment, draftPayload };
