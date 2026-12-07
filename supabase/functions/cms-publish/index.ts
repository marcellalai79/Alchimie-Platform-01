import { publishRequest } from './dispatch.mjs';

async function rpc(name: string, args: Record<string, string>) {
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const response = await fetch(Deno.env.get('SUPABASE_URL') + '/rest/v1/rpc/' + name, {
    method:'POST', headers:{apikey:key, Authorization:'Bearer ' + key, 'Content-Type':'application/json'},
    body:JSON.stringify(args), signal:AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error('Release database unavailable');
  return name === 'claim_cms_release' ? await response.json() : undefined;
}

Deno.serve(async request => {
  try { return await publishRequest(request, {rpc, token:Deno.env.get('CMS_PUBLISH_DISPATCH_TOKEN')}); }
  catch { return new Response(null, {status:503}); }
});
