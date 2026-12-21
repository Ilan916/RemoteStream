// Test de bout en bout du contrôle exclusif, sur le projet Supabase de développement.
// Deux comptes de test confirmés sont nécessaires (jamais commités) :
//   TEST_A_EMAIL / TEST_A_PASSWORD (propriétaire) et TEST_B_EMAIL / TEST_B_PASSWORD (intrus)
// Adresse et clé publique lues dans server/.env. Usage (depuis server/) :
//   node --env-file=.env ../supabase/tests/control-concurrency.mjs
// Laisse un appareil et deux télécommandes sur le compte A : à supprimer ensuite (Mes appareils).
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
vm.runInThisContext(fs.readFileSync(new URL('../../pwa/vendor/supabase.js', import.meta.url), 'utf8'));
const { createClient } = globalThis.supabase;
const U = process.env.SUPABASE_URL, K = process.env.SUPABASE_PUBLISHABLE_KEY;
const env = (k) => process.env[k] || (console.error(`Variable manquante : ${k}`), process.exit(2));
const mk = () => createClient(U, K, { auth: { persistSession: false, autoRefreshToken: false } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? '✔' : '✖'} ${name}${extra ? ' — ' + extra : ''}`); };
const wait = async (cond, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (cond()) return true; await sleep(100); } return false; };

// Extension (identité anonyme) + code ; compte A associe et enregistre deux téléphones
const dev = mk(); await dev.auth.signInAnonymously();
const { data: codeRows } = await dev.rpc('create_pairing_code', { p_kind: 'browser_extension', p_name: 'Chrome test', p_capabilities: [] });
const phone1 = mk(), phone2 = mk(), intruder = mk();
await phone1.auth.signInWithPassword({ email: env('TEST_A_EMAIL'), password: env('TEST_A_PASSWORD') });
await phone2.auth.signInWithPassword({ email: env('TEST_A_EMAIL'), password: env('TEST_A_PASSWORD') });
await intruder.auth.signInWithPassword({ email: env('TEST_B_EMAIL'), password: env('TEST_B_PASSWORD') });
const { data: target } = await phone1.rpc('claim_pairing_code', { p_code: codeRows[0].code });
const { data: c1 } = await phone1.rpc('register_controller', { p_device_id: null, p_kind: 'pwa', p_name: 'Téléphone 1' });
const { data: c2 } = await phone2.rpc('register_controller', { p_device_id: null, p_kind: 'pwa', p_name: 'Téléphone 2' });
check('appairage et deux télécommandes', !!target && !!c1 && !!c2);

// Appareil : canal privé, vérification du jeton comme extension/cloud.js
let leaseHash = null; const executed = []; 
const refresh = async () => { const { data } = await dev.from('control_leases').select('token_hash').eq('target_device_id', target).maybeSingle(); leaseHash = data && data.token_hash; };
await dev.realtime.setAuth(); await refresh();
const devChan = dev.channel(`device:${target}`, { config: { private: true } });
devChan.on('broadcast', { event: 'cmd' }, async ({ payload: p }) => {
  if (!(leaseHash && sha(p.token || '') === leaseHash)) await refresh();
  if (leaseHash && sha(p.token || '') === leaseHash) executed.push(`${p.from === c1 ? 'T1' : 'T2'}:${p.cmd}`);
  else devChan.send({ type: 'broadcast', event: 'host', payload: { type: 'error', code: 'control_revoked', to: p.from } });
}).on('postgres_changes', { event: '*', schema: 'public', table: 'control_leases', filter: `target_device_id=eq.${target}` }, (c) => (leaseHash = c.new && c.new.token_hash));
let devJoined = false; devChan.subscribe((s) => (devJoined = devJoined || s === 'SUBSCRIBED'));

// Téléphones : abonnés au canal et au bail
const phoneChan = async (cl, me, inbox, lost) => {
  await cl.realtime.setAuth();
  const ch = cl.channel(`device:${target}`, { config: { private: true } });
  ch.on('broadcast', { event: 'host' }, ({ payload }) => { if (!payload.to || payload.to === me) inbox.push(payload); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'control_leases', filter: `target_device_id=eq.${target}` }, (c) => { if (c.new.controller_device_id !== me) lost.push(c.new.epoch); });
  let ok = false; ch.subscribe((s) => (ok = ok || s === 'SUBSCRIBED'));
  await wait(() => ok);
  return ch;
};
const in1 = [], lost1 = [], in2 = [], lost2 = [];
const ch1 = await phoneChan(phone1, c1, in1, lost1);
const ch2 = await phoneChan(phone2, c2, in2, lost2);
check('canaux privés rejoints (appareil + 2 téléphones)', await wait(() => devJoined));
await sleep(1500);

const send = (ch, me, tok, cmd) => ch.send({ type: 'broadcast', event: 'cmd', payload: { type: 'cmd', cmd, token: tok, from: me } });
const { data: l1 } = await phone1.rpc('take_control', { p_target: target, p_controller: c1 });
await send(ch1, c1, l1[0].token, 'nav');
check('téléphone 1 pilote', await wait(() => executed.includes('T1:nav')));

const { data: l2 } = await phone2.rpc('take_control', { p_target: target, p_controller: c2 });
check('téléphone 1 informé de la reprise', await wait(() => lost1.length > 0));
await send(ch1, c1, l1[0].token, 'playpause'); // ancienne télécommande, ancien jeton
check('ancienne télécommande prévenue (control_revoked)', await wait(() => in1.some((m) => m.code === 'control_revoked')));
check('commande de l’ancienne télécommande ignorée', !executed.includes('T1:playpause'));
await send(ch2, c2, l2[0].token, 'ok');
check('téléphone 2 pilote', await wait(() => executed.includes('T2:ok')));
await send(ch1, c1, 'jeton-invente', 'back');
await sleep(1500);
check('jeton inventé refusé', !executed.includes('T1:back'));

// Intrus (autre compte) : le canal privé lui est refusé
await intruder.realtime.setAuth();
let intruderStatus = '';
intruder.channel(`device:${target}`, { config: { private: true } }).subscribe((s, err) => (intruderStatus = s));
await wait(() => intruderStatus && intruderStatus !== 'SUBSCRIBED' || false, 6000);
await sleep(1000);
check('intrus d’un autre compte refusé sur le canal', intruderStatus !== 'SUBSCRIBED', intruderStatus);
const { error: takeErr } = await intruder.rpc('take_control', { p_target: target, p_controller: c1 });
check('intrus ne peut pas prendre le contrôle', !!takeErr, takeErr && takeErr.message);

console.log(`\n${results.filter(Boolean).length}/${results.length} vérifications`);
process.exit(results.every(Boolean) ? 0 : 1);
