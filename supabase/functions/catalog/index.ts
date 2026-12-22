// Catalogue TMDB (recherche universelle) pour les comptes : portage de server/catalog/tmdb.js
// et des routes /api/catalog/* de server/server.js, mêmes paramètres et mêmes réponses.
//   GET /catalog/status · /catalog/search?q&type&lang · /catalog/providers?ids=movie:1,tv:2&region
//   GET /catalog/title/:type/:id?region&lang
//   GET /catalog/discover?type&services=netflix,prime&genres=28,35&short=1&page&region&lang (« Ce soir »)
// Accès : session d'un compte réel (pas un appareil anonyme). Clé TMDB : secret TMDB_API_KEY.
// Cache partagé dans la table catalog_cache (clé de service), mêmes durées que le serveur.
import { createClient } from 'npm:@supabase/supabase-js@2.120.1';
// Copie des champs « tmdb » de pwa/services.json (le déploiement n'embarque que ce dossier).
// À régénérer après chaque changement du catalogue :
//   node -e 'const c=require("./pwa/services.json"),o={};for(const[k,v]of Object.entries(c))if(v.tmdb)o[k]=v.tmdb;console.log(JSON.stringify(o))' > supabase/functions/catalog/providers.json
import catalogProviders from './providers.json' with { type: 'json' };

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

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
const TMDB_KEY = (Deno.env.get('TMDB_API_KEY') ?? '').trim();
const admin = createClient(URL_, SECRET, { auth: { persistSession: false } });

const API = 'https://api.themoviedb.org/3';
const IMG = 'https://image.tmdb.org/t/p/';
const HOUR = 3600 * 1000;

class CatalogError extends Error {
  constructor(public code: string, public retryAfter = 0) {
    super(code);
  }
}
const ERROR_STATUS: Record<string, number> = {
  no_key: 503, bad_key: 503, quota: 429, timeout: 504, provider_down: 502, not_found: 404, rate_limited: 429,
};

// ---------- Appel TMDB : clé v3 (api_key) ou jeton v4 (Bearer, commence par « eyJ ») ----------
async function call(path: string, params: Record<string, string | undefined> = {}) {
  if (!TMDB_KEY) throw new CatalogError('no_key');
  const url = new URL(API + path);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') url.searchParams.set(k, v);
  const headers: Record<string, string> = { accept: 'application/json' };
  if (TMDB_KEY.startsWith('eyJ')) headers.authorization = `Bearer ${TMDB_KEY}`;
  else url.searchParams.set('api_key', TMDB_KEY);
  let res: Response;
  try {
    res = await fetch(url, { headers, signal: AbortSignal.timeout(6000) });
  } catch (e) {
    throw new CatalogError((e as Error).name === 'TimeoutError' || (e as Error).name === 'AbortError' ? 'timeout' : 'provider_down');
  }
  if (res.status === 429) throw new CatalogError('quota', Number(res.headers.get('retry-after')) || 10);
  if (res.status === 401) throw new CatalogError('bad_key');
  if (res.status === 404) throw new CatalogError('not_found');
  if (!res.ok) throw new CatalogError('provider_down');
  return res.json();
}

// ---------- Cache (table catalog_cache) + déduplication des requêtes identiques en cours ----------
const inflight = new Map<string, Promise<unknown>>();

// Compteur du cache (table catalog_cache_stats) : réponse servie par le cache ou demandée à TMDB.
// Sans attendre la réponse ; EdgeRuntime.waitUntil laisse l'écriture finir après l'envoi.
function countCache(k: string, hit: boolean) {
  const p = admin.rpc('catalog_cache_bump', { p_kind: k.split('|')[0], p_hit: hit }).then(() => {}, () => {});
  (globalThis as Any).EdgeRuntime?.waitUntil?.(p);
}

function cached<T>(k: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  if (inflight.has(k)) return inflight.get(k) as Promise<T>;
  const p = (async () => {
    const { data } = await admin.from('catalog_cache').select('value').eq('key', k)
      .gt('expires_at', new Date().toISOString()).maybeSingle();
    countCache(k, !!data);
    if (data) return data.value as T;
    const value = await load();
    await admin.from('catalog_cache').upsert({ key: k, value, expires_at: new Date(Date.now() + ttlMs).toISOString() });
    if (Math.random() < 0.02) await admin.from('catalog_cache').delete().lt('expires_at', new Date().toISOString());
    return value;
  })().finally(() => inflight.delete(k));
  inflight.set(k, p);
  return p;
}

// ---------- Plateformes TMDB → services du catalogue (pwa/services.json, champ « tmdb ») ----------
const providerToService = new Map<number, string>();
for (const [id, list] of Object.entries(catalogProviders as Record<string, number[]>)) {
  for (const p of list) providerToService.set(p, id);
}

// ---------- Mise en forme ----------
const image = (path: string | null | undefined, size: string) => (path ? `${IMG}${size}${path}` : null);
const yearOf = (d?: string) => (d ? d.slice(0, 4) : '');
const normType = (t: string | null) => (t === 'movie' || t === 'tv' ? t : null);

const KIND_ORDER = ['abonnement', 'gratuit', 'abonnement_supplementaire', 'location', 'achat'];
const CHANNEL = /(channel|chaîne|add-?on)/i; // « Paramount+ Amazon Channel »…

// deno-lint-ignore no-explicit-any
type Any = any;
type Provider = { service: string | null; name: string; kind: string; logo: string | null; priority: number };

function mapProviders(entry: Any) {
  if (!entry) return [];
  const seen = new Map<number, Provider>(); // un fournisseur une fois, sous son offre la plus avantageuse
  const add = (list: Any[] | undefined, kindOf: (p: Any) => string) => {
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
  // Une ligne par service du catalogue ; les plateformes non prises en charge restent toutes listées
  const kept = new Set<string>();
  return [...seen.values()]
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.priority - b.priority)
    .filter((p) => !p.service || (!kept.has(p.service) && kept.add(p.service)))
    .map(({ priority: _, ...p }) => p);
}

// Clé de cache d'une recherche : « Amélie », « amelie » et « AMÉLIE ! » donnent la même entrée
// (minuscules, sans accents ni ponctuation, espaces réduits). TMDB reçoit le texte tapé.
const searchKey = (q: string) =>
  q.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Les résultats d'une recherche changent peu : gardés 7 jours, pour tous les comptes
function search(q: string, type: string | null, lang: string) {
  q = q.trim();
  const kind = normType(type) || 'multi';
  return cached(`search|${kind}|${lang}|${searchKey(q)}`, 7 * 24 * HOUR, async () => {
    const data = await call(`/search/${kind}`, { query: q, language: lang, include_adult: 'false' });
    return (data.results || [])
      .filter((r: Any) => kind !== 'multi' || r.media_type === 'movie' || r.media_type === 'tv')
      .slice(0, 12)
      .map((r: Any) => ({
        id: r.id,
        type: kind === 'multi' ? r.media_type : kind,
        title: r.title || r.name,
        year: yearOf(r.release_date || r.first_air_date),
        poster: image(r.poster_path, 'w185'),
        backdrop: image(r.backdrop_path, 'w780'),
      }));
  });
}

function providers(type: string, id: number, region: string) {
  if (!normType(type) || !Number.isInteger(id)) return Promise.reject(new CatalogError('not_found'));
  return cached(`providers|${type}|${id}|${region}`, 6 * HOUR, async () => {
    const data = await call(`/${type}/${id}/watch/providers`);
    return mapProviders(data.results && data.results[region]);
  });
}

async function providersBatch(ids: string[], region: string) {
  const out: Record<string, unknown> = {};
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

// Casting : 8 premiers rôles ; réalisateurs d'un film, créateurs d'une série
function formatCredits(type: string, details: Any) {
  const credits = details.credits || {};
  const cast = (credits.cast || [])
    .filter((p: Any) => p && p.name)
    .sort((a: Any, b: Any) => (a.order ?? 999) - (b.order ?? 999))
    .slice(0, 8)
    .map((p: Any) => ({ name: p.name, role: p.character || '', photo: image(p.profile_path, 'w185') }));
  const people: string[] = type === 'tv'
    ? (details.created_by || []).map((p: Any) => p.name)
    : (credits.crew || []).filter((p: Any) => p.job === 'Director').map((p: Any) => p.name);
  return { cast, directors: [...new Set(people.filter(Boolean))].slice(0, 3) };
}

async function title(type: string, id: number, region: string, lang: string) {
  // Seule la fiche mise en forme reste en cache (l'équipe complète peut peser lourd)
  const sheet = await cached(`title|${type}|${id}|${lang}`, 24 * HOUR, async () => {
    const d = await call(`/${type}/${id}`, { language: lang, append_to_response: 'credits' });
    const { cast, directors } = formatCredits(type, d);
    return {
      id,
      type,
      title: d.title || d.name,
      year: yearOf(d.release_date || d.first_air_date),
      poster: image(d.poster_path, 'w342'),
      backdrop: image(d.backdrop_path, 'w780'),
      overview: d.overview || '',
      genres: (d.genres || []).map((g: Any) => g.name),
      runtime: type === 'movie' ? d.runtime || null : (d.episode_run_time || [])[0] || null,
      seasons: type === 'tv' ? d.number_of_seasons || null : null,
      cast,
      directors,
    };
  });
  return { ...sheet, providers: await providers(type, id, region) };
}

// ---------- « Ce soir » : paquet de cartes sur mes plateformes, sans ce que j'ai déjà vu ou swipé ----------
// Une page TMDB « discover » (abonnements seulement, titres assez notés) mise en cache, puis les titres
// connus de la personne (Bibliothèque hors titres retirés, swipes ; lus avec sa session, donc ses lignes
// seulement) sont retirés.
// On enchaîne jusqu'à 3 pages pour garder au moins 12 cartes ; nextPage permet de continuer.
type Seen = Set<string>;
async function seenBy(asCaller: Any): Promise<Seen> {
  const [lib, sw] = await Promise.all([
    asCaller.from('library_titles').select('tmdb_type, tmdb_id').is('deleted_at', null).limit(5000),
    asCaller.from('swipes').select('tmdb_type, tmdb_id').limit(5000),
  ]);
  return new Set([...(lib.data || []), ...(sw.data || [])].map((r: Any) => `${r.tmdb_type}:${r.tmdb_id}`));
}

function discoverPage(type: string, providerIds: number[], genres: string, short: boolean, region: string, lang: string, page: number) {
  const k = `discover|${type}|${region}|${lang}|${providerIds.join('|')}|${genres}|${short ? 1 : 0}|${page}`;
  return cached(k, 6 * HOUR, async () => {
    const data = await call(`/discover/${type}`, {
      language: lang,
      watch_region: region,
      with_watch_providers: providerIds.join('|'),
      with_watch_monetization_types: 'flatrate',
      with_genres: genres || undefined,
      'with_runtime.lte': short ? '90' : undefined,
      'vote_count.gte': type === 'movie' ? '300' : '150',
      'vote_average.gte': '6.5',
      sort_by: 'popularity.desc',
      include_adult: 'false',
      page: String(page),
    });
    return {
      totalPages: Math.min(data.total_pages || 1, 500),
      results: (data.results || []).map((r: Any) => ({
        id: r.id,
        type,
        title: r.title || r.name,
        year: yearOf(r.release_date || r.first_air_date),
        poster: image(r.poster_path, 'w500'),
        backdrop: image(r.backdrop_path, 'w780'),
        overview: r.overview || '',
        genreIds: (r.genre_ids || []).slice(0, 12),
        rating: r.vote_average ? Math.round(r.vote_average * 10) / 10 : null,
      })),
    };
  });
}

async function discover(asCaller: Any, type: string, services: string[], genres: string, short: boolean, region: string, lang: string, page: number) {
  const providerIds = [...new Set(services.flatMap((s) => (catalogProviders as Record<string, number[]>)[s] || []))].sort((a, b) => a - b);
  if (!providerIds.length) return { results: [], nextPage: null };
  const seen = await seenBy(asCaller);
  const out: Any[] = [];
  let p = page;
  let total = page;
  for (let i = 0; i < 3 && out.length < 12 && p <= total; i++, p++) {
    const r = await discoverPage(type, providerIds, genres, short, region, lang, p);
    total = r.totalPages;
    for (const c of r.results) if (!seen.has(`${c.type}:${c.id}`) && !out.some((o) => o.id === c.id)) out.push(c);
  }
  return { results: out, nextPage: p <= total ? p : null };
}

// ---------- Routes ----------
const REGION = /^[A-Z]{2}$/;
const LANG = /^[a-z]{2}-[A-Z]{2}$/;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'GET') return reply(405, { error: 'method_not_allowed' });
  const authorization = req.headers.get('Authorization');
  if (!authorization) return reply(401, { error: 'unauthorized' });
  const asCaller = createClient(URL_, PUBLISHABLE, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const { data: { user } } = await asCaller.auth.getUser();
  if (!user || user.is_anonymous) return reply(401, { error: 'unauthorized' });

  const url = new URL(req.url);
  const route = url.pathname.replace(/^.*?\/catalog\/?/, '');
  const p = url.searchParams;
  const region = REGION.test(p.get('region') || '') ? p.get('region')! : 'FR';
  const lang = LANG.test(p.get('lang') || '') ? p.get('lang')! : 'fr-FR';
  try {
    // Pas de budget quotidien ici (sans état) : quotaLeft null = inconnu
    if (route === 'status') return reply(200, { tmdb: !!TMDB_KEY, quotaLeft: null });

    if (route === 'search') {
      const q = (p.get('q') || '').trim().slice(0, 100);
      if (searchKey(q).length < 2) return reply(200, { results: [] });
      return reply(200, { results: await search(q, p.get('type'), lang) });
    }

    if (route === 'providers') {
      const ids = (p.get('ids') || '').split(',').filter((x) => /^(movie|tv):\d+$/.test(x));
      return reply(200, { providers: await providersBatch(ids, region) });
    }

    if (route === 'discover') {
      const type = normType(p.get('type')) || 'movie';
      const services = (p.get('services') || '').split(',').filter((s) => /^[a-z0-9]{2,20}$/.test(s)).slice(0, 20);
      const genres = (p.get('genres') || '').split(',').filter((g) => /^\d{1,6}$/.test(g)).slice(0, 4).join('|');
      const page = Math.min(Math.max(Number(p.get('page')) || 1, 1), 500);
      return reply(200, await discover(asCaller, type, services, genres, p.get('short') === '1', region, lang, page));
    }

    const m = route.match(/^title\/(movie|tv)\/(\d+)$/);
    if (m) return reply(200, await title(m[1], Number(m[2]), region, lang));

    return reply(404, { error: 'not_found' });
  } catch (err) {
    const e = err as CatalogError;
    const code = e.code && ERROR_STATUS[e.code] ? e.code : 'provider_down';
    if (!e.code) console.error('Erreur catalogue :', (err as Error).message);
    return reply(ERROR_STATUS[code], { error: code, retryAfter: e.retryAfter || undefined });
  }
});
