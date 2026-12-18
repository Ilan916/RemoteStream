// TMDB : recherche, plateformes disponibles (données JustWatch) et fiche détaillée.
// Toutes les réponses passent par cached() (cache, déduplication, budget).
import fs from 'node:fs';
import { cached, fetchJson, CatalogError } from './http.js';

const API = 'https://api.themoviedb.org/3';
const IMG = 'https://image.tmdb.org/t/p/';
const HOUR = 3600 * 1000;

const key = () => (process.env.TMDB_API_KEY || '').trim();
export const hasKey = () => !!key();

// Clé v3 (paramètre api_key) ou jeton v4 (en-tête Bearer, commence par « eyJ »)
function call(path, params = {}) {
  if (!hasKey()) throw new CatalogError('no_key');
  const url = new URL(API + path);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') url.searchParams.set(k, v);
  const headers = { accept: 'application/json' };
  if (key().startsWith('eyJ')) headers.authorization = `Bearer ${key()}`;
  else url.searchParams.set('api_key', key());
  return fetchJson(url, headers);
}

// ---------- Plateformes TMDB → services du catalogue (pwa/services.json, champ « tmdb ») ----------
const CATALOG_FILE = new URL('../../pwa/services.json', import.meta.url);
let providerToService = new Map();

function loadCatalog() {
  try {
    const catalog = JSON.parse(fs.readFileSync(CATALOG_FILE, 'utf8'));
    const map = new Map();
    for (const [id, s] of Object.entries(catalog)) for (const p of s.tmdb || []) map.set(p, id);
    providerToService = map;
  } catch {
    /* catalogue illisible : les plateformes restent « non prises en charge » */
  }
}
loadCatalog();
fs.watchFile(CATALOG_FILE, { interval: 5000 }, loadCatalog).unref(); // pris en compte sans redémarrer

// ---------- Mise en forme ----------
const image = (path, size) => (path ? `${IMG}${size}${path}` : null);
const yearOf = (d) => (d ? d.slice(0, 4) : '');
const normType = (t) => (t === 'movie' || t === 'tv' ? t : null);

// Types d'offre affichés : inclus, gratuit, abonnement supplémentaire, location, achat
const KIND_ORDER = ['abonnement', 'gratuit', 'abonnement_supplementaire', 'location', 'achat'];
const CHANNEL = /(channel|chaîne|add-?on)/i; // « Paramount+ Amazon Channel »…

function mapProviders(entry) {
  if (!entry) return [];
  const seen = new Map(); // un fournisseur n'apparaît qu'une fois, sous son offre la plus avantageuse
  const add = (list, kindOf) => {
    for (const p of list || []) {
      const kind = kindOf(p);
      const prev = seen.get(p.provider_id);
      if (prev && KIND_ORDER.indexOf(prev.kind) <= KIND_ORDER.indexOf(kind)) continue;
      seen.set(p.provider_id, {
        service: providerToService.get(p.provider_id) || null,
        name: p.provider_name,
        kind,
        logo: image(p.logo_path, 'w92'),
        priority: p.display_priority ?? 999,
      });
    }
  };
  add(entry.flatrate, (p) => (CHANNEL.test(p.provider_name) ? 'abonnement_supplementaire' : 'abonnement'));
  add(entry.free, () => 'gratuit');
  add(entry.ads, () => 'gratuit');
  add(entry.rent, () => 'location');
  add(entry.buy, () => 'achat');
  // Une ligne par service du catalogue (ex. « Netflix » et « Netflix Standard with Ads ») :
  // on garde la plus avantageuse ; les plateformes non prises en charge restent toutes listées
  const services = new Set();
  return [...seen.values()]
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.priority - b.priority)
    .filter((p) => !p.service || (!services.has(p.service) && services.add(p.service)))
    .map(({ priority, ...p }) => p);
}

// ---------- Recherche ----------
export function search(q, type, lang) {
  q = q.trim().toLowerCase();
  const kind = normType(type) || 'multi';
  return cached(`search|${kind}|${lang}|${q}`, HOUR, async () => {
    const data = await call(`/search/${kind}`, { query: q, language: lang, include_adult: 'false' });
    return (data.results || [])
      .filter((r) => kind !== 'multi' || r.media_type === 'movie' || r.media_type === 'tv')
      .slice(0, 12)
      .map((r) => ({
        id: r.id,
        type: kind === 'multi' ? r.media_type : kind,
        title: r.title || r.name,
        year: yearOf(r.release_date || r.first_air_date),
        poster: image(r.poster_path, 'w185'),
        backdrop: image(r.backdrop_path, 'w780'),
      }));
  });
}

// ---------- Plateformes d'un titre ----------
export function providers(type, id, region) {
  if (!normType(type) || !Number.isInteger(id)) return Promise.reject(new CatalogError('not_found'));
  return cached(`providers|${type}|${id}|${region}`, 6 * HOUR, async () => {
    const data = await call(`/${type}/${id}/watch/providers`);
    return mapProviders(data.results && data.results[region]);
  });
}

// Plusieurs titres d'un coup (liste des résultats) : 8 au plus, une erreur n'empêche pas les autres
export async function providersBatch(ids, region) {
  const out = {};
  await Promise.all(ids.slice(0, 8).map(async (ref) => {
    const [type, raw] = ref.split(':');
    try {
      out[ref] = await providers(type, Number(raw), region);
    } catch {
      out[ref] = null; // inconnu : le téléphone garde le squelette
    }
  }));
  return out;
}

// ---------- Fiche détaillée (chargée seulement à l'ouverture) ----------
// Casting : 8 premiers rôles (nom, personnage, photo) ; réalisateurs d'un film, créateurs d'une série
export function formatCredits(type, details) {
  const credits = details.credits || {};
  const cast = (credits.cast || [])
    .filter((p) => p && p.name)
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999))
    .slice(0, 8)
    .map((p) => ({ name: p.name, role: p.character || '', photo: image(p.profile_path, 'w185') }));
  const people = type === 'tv'
    ? (details.created_by || []).map((p) => p.name)
    : (credits.crew || []).filter((p) => p.job === 'Director').map((p) => p.name);
  return { cast, directors: [...new Set(people.filter(Boolean))].slice(0, 3) };
}

export async function title(type, id, region, lang) {
  if (!normType(type) || !Number.isInteger(id)) throw new CatalogError('not_found');
  // Crédits dans le même appel (append_to_response) : aucune requête de plus, même cache
  // (l'équipe complète peut peser lourd : seul le résumé reste en cache)
  const details = await cached(`details+credits|${type}|${id}|${lang}`, 24 * HOUR, async () => {
    const { credits, ...d } = await call(`/${type}/${id}`, { language: lang, append_to_response: 'credits' });
    return { ...d, people: formatCredits(type, { ...d, credits }) };
  });
  return {
    id,
    type,
    title: details.title || details.name,
    year: yearOf(details.release_date || details.first_air_date),
    poster: image(details.poster_path, 'w342'),
    backdrop: image(details.backdrop_path, 'w780'),
    overview: details.overview || '',
    genres: (details.genres || []).map((g) => g.name),
    runtime: type === 'movie' ? details.runtime || null : (details.episode_run_time || [])[0] || null,
    seasons: type === 'tv' ? details.number_of_seasons || null : null,
    cast: details.people.cast,
    directors: details.people.directors,
    providers: await providers(type, id, region),
  };
}

// Plateformes TMDB d'un pays (pour relever les identifiants du catalogue)
export const providerList = (type, region) =>
  cached(`providerlist|${type}|${region}`, 24 * HOUR, () => call(`/watch/providers/${type}`, { watch_region: region }));

// Nombre d'épisodes d'une saison (statut « série terminée » de la bibliothèque)
export function seasonEpisodeCount(id, season) {
  if (!Number.isInteger(id) || !Number.isInteger(season)) return Promise.reject(new CatalogError('not_found'));
  return cached(`season|${id}|${season}`, 24 * HOUR, async () => {
    const data = await call(`/tv/${id}/season/${season}`);
    return (data.episodes || []).length || null;
  });
}
