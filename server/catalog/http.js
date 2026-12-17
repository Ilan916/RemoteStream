// Accès économe au fournisseur de catalogue (TMDB) : cache, déduplication des requêtes
// identiques en cours, délai d'attente, budget quotidien, pause après un 429, statistiques.
// Isolé du relais WebSocket : une panne ici ne touche jamais la télécommande.

export class CatalogError extends Error {
  // code : no_key | bad_key | quota | timeout | provider_down | not_found
  constructor(code, retryAfter = 0) {
    super(code);
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export const stats = {
  providerCalls: 0, // appels réellement envoyés au fournisseur
  cacheHits: 0,
  deduped: 0, // requêtes identiques servies par un appel déjà en cours
  errors: 0,
  rateLimited: 0, // réponses 429 du fournisseur
  since: Date.now(),
};

// ---------- Cache LRU avec durée de vie ----------
const MAX_ENTRIES = 500;
const cache = new Map(); // clé → { value, expires }

function cacheGet(key) {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (hit.expires < Date.now()) {
    cache.delete(key);
    return undefined;
  }
  cache.delete(key); // remis en tête (plus récemment utilisé)
  cache.set(key, hit);
  return hit.value;
}

function cacheSet(key, value, ttlMs) {
  cache.set(key, { value, expires: Date.now() + ttlMs });
  while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value);
}

// ---------- Budget quotidien et pause après un 429 ----------
const DAILY_LIMIT = Number(process.env.CATALOG_DAILY_LIMIT) || 2000;
let budgetDay = new Date().toDateString();
let usedToday = 0;
let pausedUntil = 0;

export function quotaLeft() {
  if (new Date().toDateString() !== budgetDay) {
    budgetDay = new Date().toDateString();
    usedToday = 0;
  }
  return Math.max(0, DAILY_LIMIT - usedToday);
}

// ---------- Appel HTTP vers le fournisseur ----------
export async function fetchJson(url, headers = {}) {
  if (pausedUntil > Date.now()) throw new CatalogError('quota', Math.ceil((pausedUntil - Date.now()) / 1000));
  if (quotaLeft() <= 0) throw new CatalogError('quota');
  usedToday++;
  stats.providerCalls++;
  let res;
  try {
    res = await fetch(url, { headers, signal: AbortSignal.timeout(6000) });
  } catch (e) {
    stats.errors++;
    throw new CatalogError(e.name === 'TimeoutError' || e.name === 'AbortError' ? 'timeout' : 'provider_down');
  }
  if (res.status === 429) {
    stats.rateLimited++;
    const wait = Number(res.headers.get('retry-after')) || 10;
    pausedUntil = Date.now() + wait * 1000;
    throw new CatalogError('quota', wait);
  }
  if (res.status === 401) {
    stats.errors++;
    throw new CatalogError('bad_key');
  }
  if (res.status === 404) throw new CatalogError('not_found');
  if (!res.ok) {
    stats.errors++;
    throw new CatalogError('provider_down');
  }
  return res.json();
}

// ---------- Cache + déduplication ----------
const inflight = new Map(); // clé → promesse en cours

export function cached(key, ttlMs, load) {
  const hit = cacheGet(key);
  if (hit !== undefined) {
    stats.cacheHits++;
    return Promise.resolve(hit);
  }
  if (inflight.has(key)) {
    stats.deduped++;
    return inflight.get(key);
  }
  const p = (async () => {
    const value = await load();
    cacheSet(key, value, ttlMs);
    return value;
  })().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

export function statsSnapshot() {
  return { ...stats, cacheEntries: cache.size, quotaLeft: quotaLeft(), dailyLimit: DAILY_LIMIT };
}
