const dispatchUrl = 'https://api.github.com/repos/marcellalai79/Alchimie-Platform-01/actions/workflows/deploy.yml/dispatches';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function publishRequest(request, {rpc, token, send = fetch}) {
  if (request.method !== 'POST') return new Response(null, {status:405, headers:{Allow:'POST'}});
  let ticket;
  try { ({ticket} = await request.json()); } catch {}
  if (typeof ticket !== 'string' || !uuid.test(ticket)) return new Response(null, {status:400});
  if (!await rpc('claim_cms_release', {delivery_ticket:ticket})) return new Response(null, {status:202});
  let outcome = 'scheduled';
  if (token) {
    try {
      const result = await send(dispatchUrl, {method:'POST',
        headers:{Authorization:'Bearer ' + token, 'Content-Type':'application/json', Accept:'application/vnd.github+json',
          'User-Agent':'Alchimie-CMS', 'X-GitHub-Api-Version':'2022-11-28'},
        body:JSON.stringify({ref:'main', inputs:{sync_media:true, cms_ticket:ticket}}),
        signal:AbortSignal.timeout(8000)});
      outcome = result.ok ? 'queued' : 'failed';
    } catch { outcome = 'failed'; }
  }
  await rpc('mark_cms_dispatch', {delivery_ticket:ticket, outcome});
  return new Response(null, {status:202});
}
