// Révocation d'un appareil : la base retire ses droits (revoke_device / unpair_self, avec la
// session de l'appelant, donc ses règles d'accès), puis on supprime son identité anonyme :
// ses jetons de session ne peuvent plus être renouvelés.
//   POST { deviceId }  par le propriétaire du compte
//   POST { self: true } par l'appareil lui-même (dissociation depuis l'extension)
import { createClient } from 'npm:@supabase/supabase-js@2.120.1';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const URL = Deno.env.get('SUPABASE_URL')!;
const key = (name: string, legacy: string) => {
  try {
    return JSON.parse(Deno.env.get(name) ?? '{}').default ?? Deno.env.get(legacy);
  } catch {
    return Deno.env.get(legacy);
  }
};
const PUBLISHABLE = key('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
const SECRET = key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });
  const authorization = req.headers.get('Authorization');
  if (!authorization) return reply(401, { error: 'unauthorized' });

  let body: { deviceId?: string; self?: boolean };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: 'bad_request' });
  }
  if (!body.self && !(typeof body.deviceId === 'string' && UUID.test(body.deviceId))) return reply(400, { error: 'bad_request' });

  // Client « au nom de l'appelant » : les fonctions SQL vérifient elles-mêmes qui appelle
  const asCaller = createClient(URL, PUBLISHABLE, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const { data: authUid, error } = body.self
    ? await asCaller.rpc('unpair_self')
    : await asCaller.rpc('revoke_device', { p_device: body.deviceId });
  if (error) return reply(400, { error: error.message });

  if (authUid) {
    const admin = createClient(URL, SECRET, { auth: { persistSession: false } });
    const { error: delError } = await admin.auth.admin.deleteUser(authUid as string);
    if (delError) console.error('suppression de l’identité de l’appareil :', delError.message);
  }
  return reply(200, { ok: true });
});
