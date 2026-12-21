// Suppression du compte, à la demande de l'utilisateur (Confidentialité) :
//  1. connexion récente exigée (15 min), sinon « reauth_required » ;
//  2. toutes les sessions du compte fermées ;
//  3. identités des appareils associés supprimées (leurs sessions aussi) ;
//  4. photo de profil supprimée ;
//  5. compte supprimé : profil, réglages, appareils, historique, droits partent en cascade.
import { createClient } from 'npm:@supabase/supabase-js@2.120.1';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const URL_ = Deno.env.get('SUPABASE_URL')!;
const key = (name: string, legacy: string) => {
  try {
    return JSON.parse(Deno.env.get(name) ?? '{}').default ?? Deno.env.get(legacy);
  } catch {
    return Deno.env.get(legacy);
  }
};
const PUBLISHABLE = key('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
const SECRET = key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
const RECENT_MS = 15 * 60 * 1000;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });
  const authorization = req.headers.get('Authorization');
  if (!authorization) return reply(401, { error: 'unauthorized' });

  const asCaller = createClient(URL_, PUBLISHABLE, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const { data: { user } } = await asCaller.auth.getUser();
  if (!user || user.is_anonymous) return reply(401, { error: 'unauthorized' });
  const lastSignIn = Date.parse(user.last_sign_in_at ?? '') || 0;
  if (Date.now() - lastSignIn > RECENT_MS) return reply(403, { error: 'reauth_required' });

  const admin = createClient(URL_, SECRET, { auth: { persistSession: false } });

  // Sessions du compte (toutes, sur tous les appareils)
  await admin.auth.admin.signOut(authorization.replace(/^Bearer\s+/i, ''), 'global').catch(() => {});

  // Identités des appareils associés (extensions, futures TV)
  const { data: devices } = await admin.from('devices').select('auth_uid').eq('user_id', user.id).not('auth_uid', 'is', null);
  for (const d of devices ?? []) {
    const { error } = await admin.auth.admin.deleteUser(d.auth_uid);
    if (error) console.error('identité d’appareil :', error.message);
  }

  // Photo de profil
  const { data: files } = await admin.storage.from('avatars').list(user.id);
  if (files && files.length) await admin.storage.from('avatars').remove(files.map((f) => `${user.id}/${f.name}`));

  // Compte : le reste part en cascade (clés étrangères « on delete cascade »)
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) return reply(500, { error: 'internal' });
  return reply(200, { ok: true });
});
