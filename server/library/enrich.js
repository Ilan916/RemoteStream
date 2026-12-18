// Enrichissement TMDB paresseux de la bibliothèque : affiche, identifiant TMDB et, pour une
// série, son dernier épisode (pour savoir si elle est terminée). Une seule fois par film ou
// série, en arrière-plan, une demande à la fois. Tout passe par catalog/tmdb.js (cache, budget,
// déduplication) : jamais d'appel direct à TMDB. Sans clé ou en cas d'erreur, rien ne change.
import { groupOf } from './store.js';

const LANG = 'fr-FR';
const REGION = 'FR';
const TRANSIENT = new Set(['quota', 'timeout', 'provider_down']);
const RECHECK = 7 * 24 * 3600 * 1000; // fin de série revérifiée chaque semaine (nouvelle saison)

const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// tmdb : module catalog/tmdb.js (injecté dans les tests)
export function createEnricher(store, tmdb, { log = () => {}, now = () => Date.now() } = {}) {
  const attempted = new Set(); // groupes déjà traités depuis le lancement
  const queue = [];
  let running = false;

  async function enrichGroup(contentId) {
    const e = store.rawEntry(contentId);
    if (!e || e.deletedAt) return;
    const series = !!e.seriesKey;
    const query = series ? e.seriesTitle : e.title;
    if (!query) return;

    let ref = e.tmdb;
    let poster = e.poster;
    let backdrop = e.backdrop || null; // image large (Accueil)
    if (!ref) {
      const type = series ? 'tv' : e.type === 'movie' ? 'movie' : null;
      const results = await tmdb.search(query, type, LANG);
      const usable = results.filter((r) => r.type === 'movie' || r.type === 'tv');
      // Titre identique d'abord, sinon le premier résultat (le plus pertinent pour TMDB)
      const hit = usable.find((r) => norm(r.title) === norm(query)) || usable[0];
      if (!hit) return;
      ref = { type: hit.type, id: hit.id };
      poster = hit.poster || poster;
      backdrop = hit.backdrop || backdrop;
    }

    // Série : dernière saison puis son nombre d'épisodes
    // (relue aussi s'il manque l'image large d'une série déjà identifiée)
    if (ref.type === 'tv' && (!ref.checkedAt || now() - ref.checkedAt > RECHECK || !backdrop)) {
      const details = await tmdb.title('tv', ref.id, REGION, LANG);
      const lastSeason = details.seasons;
      const lastEpisode = lastSeason ? await tmdb.seasonEpisodeCount(ref.id, lastSeason) : null;
      ref = { type: 'tv', id: ref.id, lastSeason: lastSeason || null, lastEpisode: lastEpisode || null, checkedAt: now() };
      poster = poster || details.poster;
      backdrop = backdrop || details.backdrop;
    }
    // Film déjà identifié sans image large (entrée antérieure) : la fiche la donne
    if (!backdrop && ref.type === 'movie') {
      const details = await tmdb.title('movie', ref.id, REGION, LANG);
      backdrop = details.backdrop;
      poster = poster || details.poster;
    }

    // '' : cherchée, aucune image large (on ne recherche plus)
    store.setEnrichment(groupOf(e), { tmdb: ref, poster, backdrop: backdrop || '' });
  }

  async function drain() {
    if (running) return;
    running = true;
    while (queue.length) {
      const { contentId, key } = queue.shift();
      try {
        await enrichGroup(contentId);
      } catch (err) {
        // Panne passagère (quota, délai, fournisseur) : on réessaiera au prochain événement
        if (TRANSIENT.has(err.code)) attempted.delete(key);
        else if (!err.code) log('Bibliothèque : enrichissement impossible :', err.message);
      }
    }
    running = false;
  }

  // À appeler après chaque événement : ne fait rien si le groupe est déjà traité
  function maybeEnrich(entry) {
    if (!entry || !tmdb.hasKey()) return;
    const key = groupOf(entry);
    const fresh = entry.tmdb && entry.backdrop != null && (entry.tmdb.type !== 'tv' || (entry.tmdb.checkedAt && now() - entry.tmdb.checkedAt <= RECHECK));
    if (fresh || attempted.has(key)) return;
    attempted.add(key);
    queue.push({ contentId: entry.contentId, key });
    drain();
  }

  // Attendre la fin de la file (tests)
  async function idle() {
    while (running || queue.length) await new Promise((r) => setTimeout(r, 5));
  }

  return { maybeEnrich, idle };
}
