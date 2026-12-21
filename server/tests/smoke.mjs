// Non-régression de bout en bout, à lancer avec le serveur démarré et Chrome ouvert :
//   npm run smoke                  lecture seule : rien ne change dans Chrome
//   npm run smoke -- --actions     + pause / lecture (remis comme avant) si une vidéo est ouverte
//   npm run smoke -- --open        + recherche universelle (ouvre Interstellar sur Netflix) et reprise
// Chaque vérification affiche ✔ réussie, ✖ échouée ou – ignorée (avec la raison).
// Code de sortie 1 si au moins une vérification échoue.
import fs from 'node:fs';
import WebSocket from 'ws';

const PORT = process.env.PORT || 8787;
const BASE = `http://127.0.0.1:${PORT}`;
const PIN = process.env.PIN || fs.readFileSync(new URL('../.pin', import.meta.url), 'utf8').trim();
const ACTIONS = process.argv.includes('--actions');
const OPEN = process.argv.includes('--open');

const results = [];
class Skip extends Error {}
const skip = (why) => {
  throw new Skip(why);
};
async function check(name, fn) {
  try {
    const note = await fn();
    results.push(['ok', name, note || '']);
    console.log(`✔ ${name}${note ? ` — ${note}` : ''}`);
  } catch (err) {
    const skipped = err instanceof Skip;
    results.push([skipped ? 'skip' : 'fail', name, err.message]);
    console.log(`${skipped ? '–' : '✖'} ${name} — ${err.message}`);
  }
}
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

// ---------- HTTP ----------
async function api(path, { pin = PIN, method = 'GET', body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(pin ? { 'X-Pin': pin } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {}
  return { status: res.status, data };
}

// ---------- WebSocket (comme le téléphone) ----------
let ws;
const inbox = [];
const waiters = new Set();
function connect() {
  return new Promise((resolve, reject) => {
    ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws?role=remote&pin=${PIN}`);
    ws.on('message', (d) => {
      const m = JSON.parse(d);
      inbox.push({ ...m, at: Date.now() });
      for (const w of waiters) if (w.pred(m)) w.done(m);
    });
    ws.on('open', resolve);
    ws.on('error', reject);
    ws.on('close', (code) => code === 4001 && console.log('PIN refusé par le serveur'));
  });
}
// Premier message (déjà reçu depuis « since », ou à venir) qui satisfait pred
function waitFor(pred, timeout = 4000, since = 0) {
  const seen = inbox.find((m) => m.at >= since && pred(m));
  if (seen) return Promise.resolve(seen);
  return new Promise((resolve, reject) => {
    const w = {
      pred,
      done: (m) => {
        clearTimeout(timer);
        waiters.delete(w);
        resolve(m);
      },
    };
    const timer = setTimeout(() => {
      waiters.delete(w);
      reject(new Error(`pas de réponse en ${timeout / 1000} s`));
    }, timeout);
    waiters.add(w);
  });
}
function ask(cmd, extra, pred, timeout) {
  const since = Date.now();
  ws.send(JSON.stringify({ ...extra, type: 'cmd', cmd }));
  return waitFor(pred, timeout, since);
}
const lastStatus = () => [...inbox].reverse().find((m) => m.type === 'status');

// =====================================================================
console.log(`Stream Remote — non-régression (${BASE})${ACTIONS ? ' + actions' : ''}${OPEN ? ' + ouverture' : ''}\n`);

await check('serveur : la télécommande est servie', async () => {
  const res = await fetch(`${BASE}/`);
  assert(res.ok, `HTTP ${res.status}`);
  const html = await res.text();
  assert(html.includes('i18n.js') && html.includes('app.js'), 'page incomplète');
});

await check('i18n : dictionnaires servis', async () => {
  const index = await (await fetch(`${BASE}/i18n/index.json`)).json();
  for (const l of index.languages) assert((await fetch(`${BASE}/i18n/${l.code}.json`)).ok, `${l.code}.json manquant`);
  return index.languages.map((l) => l.code).join(', ');
});

await check('comptes : configuration publique servie', async () => {
  const c = await (await fetch(`${BASE}/config.json`)).json();
  if (!c.supabaseUrl) skip('comptes non configurés (server/.env)');
  assert(/^https:\/\//.test(c.supabaseUrl) && /^sb_publishable_|^eyJ/.test(c.supabaseKey), 'adresse ou clé publique invalide');
  assert(!/service_role|sb_secret_/.test(JSON.stringify(c)), 'une clé secrète serait exposée');
  return c.providers.join(', ');
});

await check('comptes : QR code d’appairage réservé à l’ordinateur', async () => {
  const res = await fetch(`${BASE}/qr-pair.svg?code=ABCD2345`);
  assert(res.status === 200 && (res.headers.get('content-type') || '').includes('svg'), `HTTP ${res.status}`);
  const bad = await fetch(`${BASE}/qr-pair.svg?code=<script>`);
  assert(bad.status === 400, 'code invalide accepté');
});

await check('bibliothèque : export protégé par le PIN', async () => {
  assert((await api('/api/library/export', { pin: '' })).status === 401, 'export sans PIN accepté');
  const { status, data } = await api('/api/library/export');
  assert(status === 200 && Array.isArray(data.entries), `HTTP ${status}`);
  return `${data.entries.length} contenus`;
});

await check('sécurité : API refusée sans PIN', async () => {
  const { status } = await api('/api/library', { pin: '' });
  assert(status === 401, `HTTP ${status} au lieu de 401`);
});

await check('bibliothèque : lecture', async () => {
  const { status, data } = await api('/api/library');
  assert(status === 200, `HTTP ${status}`);
  for (const k of ['resume', 'watchlist', 'seriesInProgress', 'moviesWatched', 'seriesCompleted']) assert(Array.isArray(data[k]), `${k} absent`);
  return `${data.resume.length} à reprendre, ${data.watchlist.length} dans Ma liste`;
});

await check('bibliothèque : Ma liste (ajout puis retrait)', async () => {
  const before = (await api('/api/library')).data.watchlist.some((w) => w.tmdb.id === 157336 && w.tmdb.type === 'movie');
  if (before) skip('Interstellar déjà dans Ma liste : laissé tel quel');
  const add = await api('/api/library/watchlist', { method: 'POST', body: { type: 'movie', id: 157336, title: 'Interstellar', year: '2014' } });
  assert(add.status === 200, `ajout : HTTP ${add.status}`);
  const del = await api('/api/library/watchlist/movie/157336', { method: 'DELETE' });
  assert(del.status === 200, `retrait : HTTP ${del.status}`);
});

let catalogOk = false;
await check('recherche universelle : catalogue', async () => {
  const { data } = await api('/api/catalog/status');
  if (!data || !data.tmdb) skip('clé TMDB absente (server/.env)');
  const s = await api('/api/catalog/search?q=interstellar&type=movie&region=FR&lang=fr-FR');
  assert(s.status === 200 && s.data.results.some((r) => r.id === 157336), 'Interstellar introuvable');
  catalogOk = true;
});

await check('recherche universelle : fiche, plateformes et casting', async () => {
  if (!catalogOk) skip('catalogue indisponible');
  const { status, data } = await api('/api/catalog/title/movie/157336?region=FR&lang=fr-FR');
  assert(status === 200, `HTTP ${status}`);
  assert(Array.isArray(data.providers), 'plateformes absentes');
  assert(data.cast && data.cast.length > 0, 'casting vide');
  assert(data.directors && data.directors.includes('Christopher Nolan'), 'réalisateur absent');
  return `${data.providers.length} plateformes, ${data.cast.length} acteurs`;
});

let hostOk = false;
await check('relais : téléphone connecté, extension présente', async () => {
  await connect();
  const host = await waitFor((m) => m.type === 'host');
  if (!host.connected) skip('extension non connectée (Chrome fermé ?)');
  hostOk = true;
  return host.name || '';
});

await check('Smart Skip : réglages lus', async () => {
  if (!hostOk) skip('extension non connectée');
  const m = await ask('getSkipPrefs', {}, (x) => x.type === 'skipPrefs');
  assert(m.prefs && typeof m.prefs.enabled === 'boolean', 'réglages invalides');
  assert(m.support && m.support.netflix, 'plateformes prises en charge absentes');
});

await check('historique : réglage lu', async () => {
  if (!hostOk) skip('extension non connectée');
  try {
    const m = await ask('getTrackPref', {}, (x) => x.type === 'trackPref', 3000);
    return m.enabled ? 'activé' : 'désactivé';
  } catch {
    skip('pas de réponse : recharger l’extension (version antérieure)');
  }
});

let status = null;
await check('état : relevé de l’onglet de streaming', async () => {
  if (!hostOk) skip('extension non connectée');
  try {
    status = await waitFor((x) => x.type === 'status', 4000);
  } catch {
    skip('aucun onglet de streaming ouvert');
  }
  return `${status.site}${status.inPlayer ? ', lecteur ouvert' : ''}`;
});

await check('audio et sous-titres : pistes Netflix', async () => {
  if (!status || status.site !== 'netflix' || !status.inPlayer) skip('pas de lecture Netflix en cours');
  const m = await ask('getTracks', {}, (x) => x.type === 'tracks', 5000);
  assert(!m.unsupported, `non pris en charge (${m.reason || 'API introuvable'})`);
  assert(m.audio.length > 0 && m.subtitles.some((t) => t.id === 'none'), 'listes incomplètes');
  return `${m.audio.length} audio, ${m.subtitles.length} sous-titres`;
});

await check('lecture : pause puis reprise (--actions)', async () => {
  if (!ACTIONS) skip('ajouter --actions');
  if (!status || !status.inPlayer) skip('pas de vidéo ouverte');
  const before = lastStatus().paused;
  ask('playpause', {}, () => false, 1).catch(() => {});
  const flipped = await waitFor((x) => x.type === 'status' && x.paused !== before, 5000, Date.now());
  ask('playpause', {}, () => false, 1).catch(() => {});
  await waitFor((x) => x.type === 'status' && x.paused === before, 5000, Date.now());
  return `${before ? 'en pause' : 'en lecture'} → ${flipped.paused ? 'pause' : 'lecture'} → remis`;
});

await check('recherche universelle : ouverture sur Netflix (--open)', async () => {
  if (!OPEN) skip('ajouter --open (ouvre Interstellar dans Chrome)');
  if (!hostOk) skip('extension non connectée');
  const since = Date.now();
  ws.send(JSON.stringify({ type: 'cmd', cmd: 'watch', service: 'netflix', title: 'Interstellar', year: 2014, kind: 'abonnement', mediaType: 'movie' }));
  await waitFor((x) => x.type === 'watchStatus' && x.state === 'opening', 5000, since);
  const end = await waitFor((x) => x.type === 'watchStatus' && ['on_title', 'playing', 'login_required', 'subscription_required', 'failed'].includes(x.state), 40000, since);
  assert(['on_title', 'playing'].includes(end.state), `état ${end.state}`);
  return end.state;
});

await check('reprise : premier contenu de « Reprendre » (--open)', async () => {
  if (!OPEN) skip('ajouter --open (rouvre le contenu dans Chrome)');
  if (!hostOk) skip('extension non connectée');
  const { data } = await api('/api/library');
  const item = data.resume[0];
  if (!item) skip('rien à reprendre');
  const since = Date.now();
  ws.send(JSON.stringify({ type: 'cmd', cmd: 'resume', contentId: item.contentId }));
  const end = await waitFor((x) => (x.type === 'watchStatus' && x.state === 'playing') || x.type === 'error', 45000, since);
  assert(end.type !== 'error', `erreur ${end.code}`);
  return item.seriesTitle || item.title;
});

if (ws) ws.close();
const count = (k) => results.filter((r) => r[0] === k).length;
console.log(`\n${count('ok')} réussies, ${count('fail')} échouées, ${count('skip')} ignorées`);
process.exit(count('fail') ? 1 : 0);
