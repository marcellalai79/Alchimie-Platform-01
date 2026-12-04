import { handleMail } from './handler.mjs';

Deno.serve(request => handleMail(request, (key: string) => Deno.env.get(key)));
