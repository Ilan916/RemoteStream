// Serveur relais : sert la PWA et relaie les messages WebSocket
// entre la télécommande (téléphone) et l'extension Chrome (ordinateur).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';

// Recherche universelle (TMDB) : chargée à part, une erreur ici n'arrête pas le relais
let catalog = null;
let catalogHttp = null;
Promise.all([import('./catalog/tmdb.js'), import('./catalog/http.js')])
  .then(([tmdb, http]) => {
    catalog = tmdb;
    catalogHttp = http;
  })
  .catch((err) => console.error('Recherche universelle indisponible :', err.message));

// Bibliothèque de visionnage (server/data/library.json) : chargée à part elle aussi
let library = null; // { store, enricher, handle }
Promise.all([import('./library/store.js'), import('./library/routes.js'), import('./library/enrich.js'), import('./catalog/tmdb.js')])
  .then(([st, routes, enrich, tmdb]) => {
    const store = st.createStore({ log });
    st.flushOnExit(store, log);
    library = { store, enricher: enrich.createEnricher(store, tmdb, { log }), handle: routes.handleLibrary };
    // Contenus à reprendre enregistrés avant l'ajout des images larges : complétés une fois
    for (const e of store.library().resume) library.enricher.maybeEnrich(e);
  })
  .catch((err) => console.error('Bibliothèque indisponible :', err.message));

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PWA_DIR = path.resolve(__dirname, '..', 'pwa');
const PORT = Number(process.env.PORT) || 8787;
// PIN à 6 chiffres conservé entre deux lancements (fichier .pin, ignoré par git) :
// le téléphone reste appairé. Supprimer le fichier pour en générer un nouveau.
const PIN_FILE = path.join(__dirname, '.pin');
const PIN = process.env.PIN || (() => {
  try {
    const saved = fs.readFileSync(PIN_FILE, 'utf8').trim();
    if (/^\d{6}$/.test(saved)) return saved;
  } catch {}
  const pin = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  fs.writeFileSync(PIN_FILE, pin);
  return pin;
})();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

// Adresses joignables depuis le téléphone : réseaux privés d'abord, VPN et ponts
// virtuels (utun, bridge, docker, vmnet…) en dernier, pour que le QR code vise le Wi-Fi.
const VIRTUAL_IFACE = /^(utun|bridge|docker|vmnet|vboxnet|llw|awdl|tun|tap|veth|br-)/i;
const PRIVATE_IP = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/;
function lanUrls() {
  const found = [];
  for (const [name, ifaces] of Object.entries(os.networkInterfaces())) {
    for (const i of ifaces || []) {
      if (i.family !== 'IPv4' || i.internal) continue;
      const rank = (VIRTUAL_IFACE.test(name) ? 2 : 0) + (PRIVATE_IP.test(i.address) ? 0 : 1);
      found.push({ rank, url: `http://${i.address}:${PORT}/?pin=${PIN}` });
    }
  }
  return found.sort((a, b) => a.rank - b.rank).map((f) => f.url);
}

// ---------- HTTP : fichiers statiques de la PWA ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');

  // QR code de l'URL de la télécommande (PIN inclus) : réservé à cet ordinateur,
  // sinon n'importe qui sur le Wi-Fi pourrait lire le PIN.
  // Comptes : adresse du projet Supabase et clé publique (publiques par nature), sans PIN
  if (url.pathname === '/config.json') {
    return json(res, 200, {
      supabaseUrl: process.env.SUPABASE_URL || null,
      supabaseKey: process.env.SUPABASE_PUBLISHABLE_KEY || null,
      providers: (process.env.AUTH_PROVIDERS || '').split(',').map((p) => p.trim()).filter(Boolean),
    });
  }
  if (url.pathname.startsWith('/api/catalog/')) return handleCatalog(req, res, url);
  if (url.pathname === '/api/library' || url.pathname.startsWith('/api/library/')) {
    return (library ? library.handle : unavailableLibrary)(req, res, url, {
      store: library && library.store, pin: PIN, blockedFor, recordFail, tooManyRequests, json, log,
    });
  }

  // QR code d'appairage au compte : adresse de la télécommande avec le code (sans PIN).
  // Réservé à cet ordinateur, comme /qr.svg.
  if (url.pathname === '/qr-pair.svg') {
    if (!LOOPBACK.has(req.socket.remoteAddress)) return res.writeHead(403).end('Forbidden');
    const code = String(url.searchParams.get('code') || '');
    const base = lanUrls()[0];
    if (!/^[A-Z2-9]{8}$/.test(code) || !base) return res.writeHead(400).end('Code invalide');
    try {
      const svg = await QRCode.toString(`${new URL(base).origin}/#pair=${code}`, { type: 'svg', margin: 1, color: { dark: '#000', light: '#fff' } });
      res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
      return res.end(svg);
    } catch {
      return res.writeHead(500).end('QR code indisponible');
    }
  }
  if (url.pathname === '/qr.svg') {
    if (!LOOPBACK.has(req.socket.remoteAddress)) return res.writeHead(403).end('Forbidden');
    const target = lanUrls()[Number(url.searchParams.get('i')) || 0];
    if (!target) return res.writeHead(404).end('Pas de réseau local');
    try {
      const svg = await QRCode.toString(target, { type: 'svg', margin: 1, color: { dark: '#000', light: '#fff' } });
      res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
      return res.end(svg);
    } catch {
      return res.writeHead(500).end('QR code indisponible');
    }
  }
  let rel;
  try {
    rel = decodeURIComponent(url.pathname);
  } catch {
    return res.writeHead(400).end('Bad request'); // ex. « /% » : sans ça, le serveur s'arrêtait
  }
  if (rel === '/') rel = '/index.html';
  const file = path.resolve(PWA_DIR, '.' + rel);
  if (!file.startsWith(PWA_DIR + path.sep)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404).end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
});

// ---------- WebSocket : relais ----------
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });
const hosts = new Set();   // extensions Chrome
const remotes = new Set(); // téléphones

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

// Seuls ces messages circulent : commandes du téléphone vers l'extension, états et
// résultats de l'extension vers le téléphone. Le reste est ignoré.
const REMOTE_CMDS = new Set(['nav', 'ok', 'back', 'open', 'search', 'pick', 'skip', 'next',
  'playpause', 'seek', 'volume', 'setvolume', 'mute', 'fullscreen', 'debug', 'getSkipPrefs', 'setSkipPrefs', 'watch', 'getTracks', 'setTrack',
  'resume', 'getTrackPref', 'setTrackPref']);
const HOST_TYPES = new Set(['status', 'results', 'error', 'debug', 'skipPrefs', 'skipEvent', 'watchStatus', 'tracks', 'track', 'trackPref']);
// Messages de l'hôte traités par le serveur lui-même, jamais relayés aux téléphones
const HOST_PRIVATE = new Set(['track']);

// Essais de PIN : 5 erreurs, puis blocage de 30 s qui double à chaque nouvel échec
const MAX_FAILS = 5;
const attempts = new Map(); // ip → { fails, until }
function blockedFor(ip) {
  const a = attempts.get(ip);
  return a && a.until > Date.now() ? Math.ceil((a.until - Date.now()) / 1000) : 0;
}
function recordFail(ip) {
  const a = attempts.get(ip) || { fails: 0, until: 0 };
  a.fails++;
  if (a.fails >= MAX_FAILS) a.until = Date.now() + 30000 * 2 ** (a.fails - MAX_FAILS);
  attempts.set(ip, a);
  log(`PIN incorrect depuis ${ip} (${a.fails} essai(s))${a.until ? ` — bloqué ${blockedFor(ip)} s` : ''}`);
}

function send(ws, obj) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(obj));
}
function broadcast(set, obj) {
  const data = JSON.stringify(obj);
  for (const ws of set) if (ws.readyState === ws.OPEN) ws.send(data);
}
// Nom lisible de l'ordinateur (« MacBook-Pro-de-Ilan.local » → « MacBook Pro de Ilan »)
const MACHINE_NAME = os.hostname().replace(/\.local$/i, '').replace(/[-_]+/g, ' ').trim() || 'Ordinateur';

function hostState() {
  return { type: 'host', connected: hosts.size > 0, name: MACHINE_NAME };
}

wss.on('connection', (ws, req) => {
  const url = new URL(req.url, 'http://x');
  const role = url.searchParams.get('role');
  const addr = req.socket.remoteAddress;

  if (role === 'host') {
    // Seule l'extension Chrome de cette machine peut être « host » : une page web ouverte
    // dans le navigateur se connecte aussi depuis 127.0.0.1, mais avec son origine http(s).
    const origin = req.headers.origin || '';
    if (!LOOPBACK.has(addr) || !origin.startsWith('chrome-extension://')) return ws.close(4003, 'host must be the extension');
    hosts.add(ws);
    send(ws, { type: 'info', pin: PIN, urls: lanUrls(), remotes: remotes.size });
    broadcast(remotes, hostState());
    log(`Extension connectée (${hosts.size})`);
  } else if (role === 'remote') {
    const wait = blockedFor(addr);
    if (wait) return ws.close(4029, String(wait));
    if (url.searchParams.get('pin') !== PIN) {
      recordFail(addr);
      return ws.close(4001, 'bad pin');
    }
    attempts.delete(addr);
    remotes.add(ws);
    send(ws, hostState());
    broadcast(hosts, { type: 'remotes', count: remotes.size });
    log(`Télécommande connectée depuis ${addr} (${remotes.size})`);
  } else {
    return ws.close(4000, 'unknown role');
  }

  ws.isAlive = true;
  ws.on('pong', () => (ws.isAlive = true));

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'ping') return send(ws, { type: 'pong' });
    if (role === 'remote') {
      if (msg.type === 'cmd' && msg.cmd === 'resume') return resumeCommand(ws, msg);
      if (msg.type === 'cmd' && REMOTE_CMDS.has(msg.cmd)) broadcast(hosts, msg);
    } else if (HOST_TYPES.has(msg.type)) {
      if (HOST_PRIVATE.has(msg.type)) return handleTrack(msg.event);
      broadcast(remotes, msg);
    }
  });

  ws.on('close', () => {
    if (role === 'host') {
      hosts.delete(ws);
      broadcast(remotes, hostState());
      log('Extension déconnectée');
    } else {
      remotes.delete(ws);
      broadcast(hosts, { type: 'remotes', count: remotes.size });
      log('Télécommande déconnectée');
    }
  });
});

// Nettoyage des connexions mortes
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 15000);

// ---------- API catalogue (recherche universelle) ----------
// PIN obligatoire (en-tête X-Pin), même compteur d'échecs que la télécommande,
// 30 requêtes par 10 s et par appareil ; statistiques réservées à l'ordinateur.
const RATE_WINDOW = 10000;
const RATE_MAX = 30;
const rate = new Map(); // ip → { start, count }

function tooManyRequests(ip) {
  const now = Date.now();
  const r = rate.get(ip);
  if (!r || now - r.start > RATE_WINDOW) {
    rate.set(ip, { start: now, count: 1 });
    return false;
  }
  return ++r.count > RATE_MAX;
}

const ERROR_STATUS = { no_key: 503, bad_key: 503, quota: 429, timeout: 504, provider_down: 502, not_found: 404, rate_limited: 429 };
const REGION = /^[A-Z]{2}$/;
const LANG = /^[a-z]{2}-[A-Z]{2}$/;

function json(res, status, body, extra = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra });
  res.end(JSON.stringify(body));
}

async function handleCatalog(req, res, url) {
  const ip = req.socket.remoteAddress;
  const route = url.pathname.slice('/api/catalog/'.length);
  try {
    if (!catalog) return json(res, 503, { error: 'provider_down' });

    // Statistiques : ordinateur seulement (popup de l'extension), sans PIN
    if (route === 'stats') {
      if (!LOOPBACK.has(ip)) return json(res, 403, { error: 'forbidden' });
      return json(res, 200, { tmdb: catalog.hasKey(), ...catalogHttp.statsSnapshot() }, { 'Access-Control-Allow-Origin': '*' });
    }

    const wait = blockedFor(ip);
    if (wait) return json(res, 429, { error: 'rate_limited', retryAfter: wait });
    if (req.headers['x-pin'] !== PIN && !(await accountSession(req))) {
      recordFail(ip);
      return json(res, 401, { error: 'bad_pin' });
    }
    if (tooManyRequests(ip)) return json(res, 429, { error: 'rate_limited', retryAfter: 10 });

    const region = REGION.test(url.searchParams.get('region') || '') ? url.searchParams.get('region') : 'FR';
    const lang = LANG.test(url.searchParams.get('lang') || '') ? url.searchParams.get('lang') : 'fr-FR';

    if (route === 'status') return json(res, 200, { tmdb: catalog.hasKey(), quotaLeft: catalogHttp.quotaLeft() });

    if (route === 'search') {
      const q = (url.searchParams.get('q') || '').trim().slice(0, 100);
      if (q.length < 2) return json(res, 200, { results: [] });
      return json(res, 200, { results: await catalog.search(q, url.searchParams.get('type'), lang) });
    }

    if (route === 'providers') {
      const ids = (url.searchParams.get('ids') || '').split(',').filter((x) => /^(movie|tv):\d+$/.test(x));
      return json(res, 200, { providers: await catalog.providersBatch(ids, region) });
    }

    const m = route.match(/^title\/(movie|tv)\/(\d+)$/);
    if (m) return json(res, 200, await catalog.title(m[1], Number(m[2]), region, lang));

    return json(res, 404, { error: 'not_found' });
  } catch (err) {
    const code = err.code && ERROR_STATUS[err.code] ? err.code : 'provider_down';
    if (!err.code) log('Erreur catalogue :', err.message);
    return json(res, ERROR_STATUS[code], { error: code, retryAfter: err.retryAfter || undefined });
  }
}

// ---------- Session de compte (mode compte, sans code PIN) ----------
// Recherche universelle : un téléphone connecté à un compte Stream Remote y a accès sans PIN.
// Le jeton est vérifié auprès de Supabase (compte réel, pas une identité d'appareil), avec un
// cache de 5 minutes. La bibliothèque locale, elle, reste protégée par le PIN : c'est
// l'historique de cet ordinateur.
const sessionCache = new Map(); // empreinte du jeton → expiration de la validation
async function accountSession(req) {
  const m = /^Bearer ([\w.-]{20,4096})$/.exec(req.headers.authorization || '');
  if (!m || !process.env.SUPABASE_URL || !process.env.SUPABASE_PUBLISHABLE_KEY) return false;
  const key = crypto.createHash('sha256').update(m[1]).digest('hex');
  const cached = sessionCache.get(key);
  if (cached && cached > Date.now()) return true;
  try {
    const res = await fetch(`${process.env.SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${m[1]}` },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return false;
    const user = await res.json();
    if (!user || !user.id || user.is_anonymous) return false;
    if (sessionCache.size > 500) sessionCache.clear();
    sessionCache.set(key, Date.now() + 5 * 60 * 1000);
    return true;
  } catch {
    return false;
  }
}

// ---------- Bibliothèque de visionnage ----------
// Événement de lecture de l'extension : validé et enregistré, puis enrichi par TMDB en
// arrière-plan. Une erreur ici ne touche jamais le relais.
function handleTrack(event) {
  if (!library) return;
  try {
    const entry = library.store.track(event);
    if (entry) library.enricher.maybeEnrich(entry);
    else log('Bibliothèque : événement refusé', JSON.stringify(event).slice(0, 400));
  } catch (err) {
    log('Bibliothèque : événement ignoré :', err.message);
  }
}

// Reprise : le téléphone ne donne que l'identifiant ; le lien vient de la bibliothèque
// (jamais du téléphone), et l'extension vérifie encore qu'il mène à la bonne plateforme.
function resumeCommand(ws, msg) {
  const entry = library && typeof msg.contentId === 'string' ? library.store.getEntry(msg.contentId) : null;
  if (!entry || !entry.link) return send(ws, { type: 'error', code: 'resume_missing' });
  broadcast(hosts, {
    type: 'cmd',
    cmd: 'resume',
    contentId: entry.contentId,
    platform: entry.platform,
    link: entry.link,
    position: entry.position,
    duration: entry.duration,
    title: entry.seriesTitle || entry.title || '',
  });
}

function unavailableLibrary(req, res) {
  json(res, 503, { error: 'unavailable' });
}

// Suivi de la consommation : un résumé toutes les 5 minutes s'il y a eu de l'activité
let lastCalls = -1;
setInterval(() => {
  if (!catalogHttp) return;
  const st = catalogHttp.statsSnapshot();
  const total = st.providerCalls + st.cacheHits;
  if (total === lastCalls) return;
  lastCalls = total;
  log(`Catalogue : ${st.providerCalls} appels TMDB, ${st.cacheHits} servis par le cache, ${st.deduped} dédupliqués, ` +
    `${st.errors} erreurs, ${st.rateLimited} quotas — reste ${st.quotaLeft}/${st.dailyLimit} aujourd'hui`);
}, 5 * 60 * 1000);

function log(...a) {
  console.log(`[${new Date().toLocaleTimeString()}]`, ...a);
}

// Une erreur imprévue ne doit jamais arrêter le serveur (la télécommande deviendrait muette)
process.on('unhandledRejection', (err) => log('Erreur non gérée :', err));
process.on('uncaughtException', (err) => {
  log('Exception non gérée :', err);
  if (err && err.code === 'EADDRINUSE') process.exit(1); // port pris : inutile de rester en vie
});

server.listen(PORT, '0.0.0.0', async () => {
  const urls = lanUrls();
  console.log('\n📺  Stream Remote — serveur prêt');
  console.log(`   Code PIN : ${PIN}`);
  console.log('   Sur ton téléphone (même Wi-Fi), ouvre :');
  for (const u of urls) console.log('   →', u);
  if (urls[0]) {
    console.log(await QRCode.toString(urls[0], { type: 'terminal', small: true }));
  }
  console.log(`   L'extension Chrome se connecte à ws://localhost:${PORT}/ws\n`);
});
