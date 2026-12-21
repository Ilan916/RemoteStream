// Bibliothèque de visionnage : historique, reprise et watchlist, stockés sur cet ordinateur
// (server/data/library.json). Source de vérité unique, privée, jamais envoyée ailleurs.
// Les enregistrements portent déjà ce qu'il faut pour une future synchronisation de compte :
// uuid, deviceId, updatedAt, deletedAt (suppression logique) et schemaVersion.
// On n'enregistre que ce qui a réellement été détecté : un champ non fourni n'est jamais inventé.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const SCHEMA_VERSION = 1;
export const MAX_EVENTS = 1000;
const SAVE_DELAY = 5000; // écritures regroupées : 5 s au plus
const TOMBSTONE_TTL = 90 * 24 * 3600 * 1000; // suppressions logiques gardées 90 jours
const COMPLETED_RATIO = 0.9; // vu à 90 % : terminé
const REWATCH_RATIO = 0.05; // revenu sous 5 % d'un titre terminé : revisionnage
const MAX_DEVICES = 20;

const DEFAULT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');

// ---------- Validation des événements « track » de l'extension ----------
const CONTENT_ID = /^[a-z0-9]+:[\w.-]{1,80}$/;
const DEVICE_ID = /^[\w.-]{1,64}$/;
const KINDS = new Set(['play', 'pause', 'progress', 'ended', 'close']);
const STATUSES = new Set(['started', 'in_progress', 'completed']);
const MEDIA_TYPES = new Set(['movie', 'episode']);
const MAX_SECONDS = 7 * 24 * 3600; // une semaine : au-delà, la valeur est absurde

const isStr = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const isNum = (v, max) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;
const isInt = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;

// Renvoie l'événement nettoyé, ou null s'il est invalide. Un champ optionnel présent mais
// mal formé rend tout l'événement invalide (mieux vaut rien qu'une donnée fausse).
export function validateTrack(ev, now = Date.now()) {
  if (!ev || typeof ev !== 'object' || Array.isArray(ev)) return null;
  const { contentId, platform, kind } = ev;
  if (typeof contentId !== 'string' || !CONTENT_ID.test(contentId)) return null;
  if (typeof platform !== 'string' || contentId.split(':')[0] !== platform) return null;
  if (!KINDS.has(kind)) return null;
  if (typeof ev.deviceId !== 'string' || !DEVICE_ID.test(ev.deviceId)) return null;

  const out = { contentId, platform, kind, deviceId: ev.deviceId };
  const opt = (name, ok, map = (v) => v) => {
    const v = ev[name];
    if (v === undefined || v === null) return true;
    if (!ok(v)) return false;
    out[name] = map(v);
    return true;
  };
  const valid =
    opt('title', (v) => isStr(v, 200), (v) => v.trim()) &&
    opt('seriesTitle', (v) => isStr(v, 200), (v) => v.trim()) &&
    opt('season', (v) => isInt(v, 9999)) &&
    opt('episode', (v) => isInt(v, 99999)) &&
    opt('position', (v) => isNum(v, MAX_SECONDS)) &&
    opt('duration', (v) => isNum(v, MAX_SECONDS) && v > 0) &&
    opt('status', (v) => STATUSES.has(v)) &&
    opt('link', (v) => isStr(v, 500) && /^https:\/\/[^\s]+$/.test(v)) &&
    opt('mediaType', (v) => MEDIA_TYPES.has(v));
  if (!valid) return null;

  // Horodatage de l'extension, s'il est plausible (pas dans le futur, pas avant 2020)
  out.at = isNum(ev.at, now + 60000) && ev.at > 1577836800000 ? ev.at : now;
  return out;
}

// Clé de regroupement d'une série : plateforme + titre normalisé (accents, casse, ponctuation)
export function seriesKeyOf(platform, seriesTitle) {
  const slug = seriesTitle
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  return slug ? `${platform}:series:${slug}` : null;
}

// ---------- Schéma et migrations ----------
function emptyData(now) {
  return { schemaVersion: SCHEMA_VERSION, trackingSince: now, deviceIds: [], entries: {}, watchlist: {}, events: [] };
}

// Chaque migration fait passer les données de la version n à n + 1 :
// MIGRATIONS[1] = (data) => { …; data.schemaVersion = 2; return data; }
const MIGRATIONS = {};

export function migrate(data, now = Date.now()) {
  if (!data || typeof data !== 'object') return emptyData(now);
  let v = Number(data.schemaVersion) || 1;
  if (v > SCHEMA_VERSION) throw new Error(`library.json en version ${v}, plus récente que ce serveur (${SCHEMA_VERSION})`);
  while (v < SCHEMA_VERSION) {
    data = MIGRATIONS[v](data);
    v = data.schemaVersion;
  }
  // Champs manquants (fichier abîmé ou écrit à la main)
  const base = emptyData(now);
  for (const k of Object.keys(base)) if (data[k] === undefined || typeof data[k] !== typeof base[k]) data[k] = base[k];
  if (!Array.isArray(data.deviceIds)) data.deviceIds = [];
  if (!Array.isArray(data.events)) data.events = [];
  if (!Number.isFinite(data.trackingSince)) data.trackingSince = now;
  data.schemaVersion = SCHEMA_VERSION;
  return data;
}

// ---------- Magasin ----------
// dir : dossier des données (un dossier temporaire dans les tests) ; now : horloge injectable.
export function createStore({ dir = DEFAULT_DIR, now = () => Date.now(), saveDelay = SAVE_DELAY, log = () => {} } = {}) {
  const file = path.join(dir, 'library.json');
  let data;
  let dirty = false;
  let timer = null;

  // ----- Lecture et écriture du fichier -----
  function load() {
    try {
      data = migrate(JSON.parse(fs.readFileSync(file, 'utf8')), now());
    } catch (err) {
      if (err.code !== 'ENOENT') {
        // Fichier illisible : mis de côté plutôt qu'écrasé, et on repart de zéro
        const aside = `${file}.corrupt-${now()}`;
        try {
          fs.renameSync(file, aside);
          log(`Bibliothèque illisible (${err.message}), mise de côté : ${aside}`);
        } catch {}
      }
      data = emptyData(now());
      dirty = true;
    }
    purgeTombstones();
  }

  // Écriture atomique : fichier temporaire puis rename (jamais de fichier à moitié écrit)
  function writeNow() {
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, file);
    dirty = false;
  }

  function scheduleSave() {
    dirty = true;
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      try {
        writeNow();
      } catch (err) {
        log('Bibliothèque : écriture impossible :', err.message);
      }
    }, saveDelay);
    timer.unref?.();
  }

  function flush() {
    if (timer) clearTimeout(timer);
    timer = null;
    if (dirty) writeNow();
  }

  function purgeTombstones() {
    const limit = now() - TOMBSTONE_TTL;
    for (const map of [data.entries, data.watchlist]) {
      for (const [k, r] of Object.entries(map)) if (r.deletedAt && r.deletedAt < limit) delete map[k];
    }
  }

  // ----- Suivi de visionnage -----
  function deriveStatus(position, duration) {
    if (position === null || duration === null) return null;
    if (position >= duration * COMPLETED_RATIO) return 'completed';
    return position > 0 ? 'in_progress' : 'started';
  }

  // Applique un événement déjà validé. Renvoie l'entrée mise à jour.
  function applyTrack(ev) {
    const t = now();
    let e = data.entries[ev.contentId];
    if (!e || e.deletedAt) {
      // Nouvelle entrée (ou entrée supprimée qui revient : on repart de zéro, même uuid)
      e = {
        id: e?.id || crypto.randomUUID(),
        contentId: ev.contentId,
        platform: ev.platform,
        type: null,
        title: null,
        seriesTitle: null,
        seriesKey: null,
        season: null,
        episode: null,
        position: null,
        duration: null,
        status: 'started',
        link: null,
        lastWatchedAt: ev.at,
        updatedAt: t,
        deletedAt: null,
        deviceId: ev.deviceId,
        tmdb: null,
        poster: null,
        backdrop: null, // null : pas encore cherchée ; '' : aucune
      };
      data.entries[ev.contentId] = e;
    }

    // Fusion : seuls les champs reçus et non nuls remplacent les valeurs connues
    const prevStatus = e.status;
    if (ev.mediaType) e.type = ev.mediaType;
    for (const k of ['title', 'seriesTitle', 'season', 'episode', 'position', 'duration', 'link']) {
      if (ev[k] !== undefined) e[k] = ev[k];
    }
    if (ev.seriesTitle) {
      e.seriesKey = seriesKeyOf(ev.platform, ev.seriesTitle);
      if (!e.type) e.type = 'episode';
      // Nouvel épisode d'une série déjà enrichie : il reprend son affiche et sa fiche TMDB
      if (!e.tmdb) {
        const sib = Object.values(data.entries).find((o) => o !== e && !o.deletedAt && o.seriesKey === e.seriesKey && o.tmdb);
        if (sib) {
          e.tmdb = sib.tmdb;
          e.poster = e.poster || sib.poster;
          if (e.backdrop == null) e.backdrop = sib.backdrop ?? null;
        }
      }
    }

    // Statut : explicite, sinon déduit de la position ; « ended » vaut « completed »
    let next = ev.status || (ev.kind === 'ended' ? 'completed' : null) ||
      deriveStatus(ev.position ?? null, ev.duration ?? e.duration);
    if (next) {
      if (prevStatus === 'completed' && next !== 'completed') {
        // Un titre terminé ne redescend pas… sauf revisionnage (retour sous 5 %)
        const pos = ev.position;
        const dur = ev.duration ?? e.duration;
        const rewatch = pos !== undefined && dur && pos < dur * REWATCH_RATIO;
        if (!rewatch) next = 'completed';
      }
      e.status = next;
    }

    if (ev.at >= e.lastWatchedAt) {
      e.lastWatchedAt = ev.at;
      e.deviceId = ev.deviceId;
    }
    e.updatedAt = t;

    if (!data.deviceIds.includes(ev.deviceId)) {
      data.deviceIds.push(ev.deviceId);
      if (data.deviceIds.length > MAX_DEVICES) data.deviceIds.shift();
    }
    data.events.push({ at: ev.at, contentId: ev.contentId, kind: ev.kind });
    if (data.events.length > MAX_EVENTS) data.events.splice(0, data.events.length - MAX_EVENTS);

    scheduleSave();
    return e;
  }

  // Valide puis applique : null si l'événement est refusé
  function track(raw) {
    const ev = validateTrack(raw, now());
    return ev ? applyTrack(ev) : null;
  }

  // ----- Enrichissement TMDB (affiche, identifiant, fin de série) -----
  // patch : { tmdb, poster, backdrop } appliqué à toutes les entrées du groupe (série ou film)
  function setEnrichment(groupKey, patch) {
    const t = now();
    let changed = false;
    for (const e of Object.values(data.entries)) {
      if (e.deletedAt || groupOf(e) !== groupKey) continue;
      if (patch.tmdb) e.tmdb = patch.tmdb;
      if (patch.poster) e.poster = patch.poster;
      if (typeof patch.backdrop === 'string' && (patch.backdrop || e.backdrop == null)) e.backdrop = patch.backdrop;
      e.updatedAt = t;
      changed = true;
    }
    if (changed) scheduleSave();
    return changed;
  }

  // ----- Lecture -----
  const live = () => Object.values(data.entries).filter((e) => !e.deletedAt);
  const byRecent = (a, b) => b.lastWatchedAt - a.lastWatchedAt;
  const isSeries = (e) => !!e.seriesKey;

  // Série complète : une entrée terminée correspond au dernier épisode de la dernière saison (TMDB)
  function seriesStatus(eps) {
    const tm = eps.find((e) => e.tmdb && e.tmdb.lastSeason)?.tmdb;
    if (!tm) return 'in_progress';
    const done = eps.some((e) => e.status === 'completed' && e.season === tm.lastSeason && e.episode === tm.lastEpisode);
    return done ? 'completed' : 'in_progress';
  }

  function seriesSummary(eps) {
    const sorted = [...eps].sort(byRecent);
    const last = sorted[0];
    return {
      seriesKey: last.seriesKey,
      seriesTitle: last.seriesTitle,
      platform: last.platform,
      tmdb: sorted.find((e) => e.tmdb)?.tmdb || null,
      poster: sorted.find((e) => e.poster)?.poster || null,
      backdrop: sorted.find((e) => e.backdrop)?.backdrop || null,
      lastWatchedAt: last.lastWatchedAt,
      episodesWatched: eps.length,
      status: seriesStatus(eps),
      last: publicEntry(last),
    };
  }

  function library() {
    const entries = live();
    const groups = new Map();
    for (const e of entries) {
      const k = groupOf(e);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(e);
    }

    // Reprise : une ligne par série (son dernier épisode vu) ou par film, s'il n'est pas terminé
    const resume = [...groups.values()]
      .map((g) => g.reduce((a, b) => (b.lastWatchedAt > a.lastWatchedAt ? b : a)))
      .filter((e) => e.status !== 'completed')
      .sort(byRecent)
      .slice(0, 20)
      .map(publicEntry);

    const series = [...groups.values()].filter((g) => isSeries(g[0])).map(seriesSummary).sort(byRecent);

    return {
      trackingSince: data.trackingSince,
      resume,
      watchlist: watchlistItems(),
      seriesInProgress: series.filter((s) => s.status === 'in_progress'),
      moviesWatched: entries.filter((e) => e.type === 'movie' && e.status === 'completed').sort(byRecent).map(publicEntry),
      seriesCompleted: series.filter((s) => s.status === 'completed'),
    };
  }

  function history({ before = Infinity, limit = 50 } = {}) {
    return live()
      .filter((e) => e.lastWatchedAt < before)
      .sort(byRecent)
      .slice(0, limit)
      .map(publicEntry);
  }

  function getEntry(contentId) {
    const e = data.entries[contentId];
    return e && !e.deletedAt ? publicEntry(e) : null;
  }

  // ----- Suppressions (logiques) -----
  // La marque de suppression ne garde que ce que la synchronisation exige (identifiants et
  // dates) : titre, lien, position et événements disparaissent du fichier tout de suite.
  function tombstone(e, t) {
    data.entries[e.contentId] = { id: e.id, contentId: e.contentId, platform: e.platform, updatedAt: t, deletedAt: t };
  }

  function deleteEntry(contentId) {
    const e = data.entries[contentId];
    if (!e || e.deletedAt) return false;
    tombstone(e, now());
    data.events = data.events.filter((x) => x.contentId !== contentId);
    scheduleSave();
    return true;
  }

  // Efface tout l'historique (entrées et événements) ; la watchlist est gardée
  function clearHistory() {
    const t = now();
    let n = 0;
    for (const e of Object.values(data.entries)) {
      if (e.deletedAt) continue;
      tombstone(e, t);
      n++;
    }
    data.events = [];
    scheduleSave();
    return n;
  }

  // ----- Watchlist -----
  function watchlistItems() {
    return Object.values(data.watchlist)
      .filter((w) => !w.deletedAt)
      .sort((a, b) => b.addedAt - a.addedAt)
      .map(({ deletedAt, ...w }) => w);
  }

  // item déjà validé : { type: 'movie'|'tv', id, title, year?, poster? }
  function addWatchlist(item) {
    const t = now();
    const key = `${item.type}:${item.id}`;
    const prev = data.watchlist[key];
    const w = {
      id: prev?.id || crypto.randomUUID(),
      tmdb: { type: item.type, id: item.id },
      title: item.title,
      year: item.year ?? prev?.year ?? null,
      poster: item.poster ?? prev?.poster ?? null,
      addedAt: prev && !prev.deletedAt ? prev.addedAt : t,
      updatedAt: t,
      deletedAt: null,
    };
    data.watchlist[key] = w;
    scheduleSave();
    const { deletedAt, ...pub } = w;
    return pub;
  }

  function removeWatchlist(type, id) {
    const key = `${type}:${id}`;
    const w = data.watchlist[key];
    if (!w || w.deletedAt) return false;
    const t = now();
    data.watchlist[key] = { id: w.id, tmdb: w.tmdb, updatedAt: t, deletedAt: t };
    scheduleSave();
    return true;
  }

  load();
  return {
    file,
    track,
    applyTrack,
    setEnrichment,
    library,
    history,
    getEntry,
    deleteEntry,
    clearHistory,
    addWatchlist,
    removeWatchlist,
    flush,
    // Accès en lecture seule pour l'enrichissement et les tests
    // Entrées et watchlist vivantes, pour l'import dans un compte
    exportAll: () => ({
      trackingSince: data.trackingSince,
      entries: live().map(publicEntry),
      watchlist: watchlistItems(),
    }),
    rawEntry: (contentId) => data.entries[contentId] || null,
    events: () => data.events,
    snapshot: () => structuredClone(data),
  };
}

// Groupe d'une entrée : sa série, sinon elle-même
export function groupOf(e) {
  return e.seriesKey || e.contentId;
}

// Ce qui part vers le téléphone : sans les champs internes de synchronisation
function publicEntry(e) {
  const { deletedAt, deviceId, ...pub } = e;
  return pub;
}

// Écrit les données en attente avant que le processus s'arrête (Ctrl+C, kill, fin normale)
export function flushOnExit(store, log = console.log) {
  const flush = () => {
    try {
      store.flush();
    } catch (err) {
      log('Bibliothèque : écriture finale impossible :', err.message);
    }
  };
  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.once(sig, () => {
      flush();
      process.exit(0);
    });
  }
  process.once('beforeExit', flush);
}
