// Règles du suivi de visionnage, sans accès à la page : identifiants, saison / épisode,
// et choix des moments où un événement mérite d'être envoyé. Testées seules (server/tests).
// « var » : le fichier peut être injecté deux fois dans la même page (réinjection).

var TrackerRules = (() => {
  const SITES = ['netflix', 'prime', 'disney', 'crunchyroll'];
  const MIN_WATCHED = 30; // secondes réellement regardées avant tout enregistrement
  const PROGRESS_EVERY = 60 * 1000; // un point toutes les 60 s de lecture…
  const PROGRESS_RATIO = 0.05; // …ou tous les 5 % de progression
  const MIN_MOVE = 10; // à moins de 10 s près, rien n'a changé

  // Identifiant de la page de lecture, ou null si ce n'est pas une page suivie
  const PAGE_ID = {
    netflix: /\/watch\/(\d+)/,
    disney: /\/(?:video|play)\/([\w-]+)/,
    crunchyroll: /\/watch\/(\w+)/,
    prime: /\/(?:detail|dp)\/(\w+)/,
  };
  function pageId(site, href) {
    const re = PAGE_ID[site];
    const m = re && String(href).match(re);
    return m ? m[1].slice(0, 60) : null;
  }

  // Lien direct, seulement en https et sans paramètres (pistes, suivi publicitaire…)
  function linkFor(site, href) {
    let u;
    try {
      u = new URL(href);
    } catch {
      return undefined;
    }
    if (u.protocol !== 'https:') return undefined;
    const id = pageId(site, href);
    if (!id) return undefined;
    if (site === 'netflix') return `https://www.netflix.com/watch/${id}`;
    if (site === 'crunchyroll') return `https://www.crunchyroll.com/watch/${id}`;
    // Disney+, Prime : chemin jusqu'à l'identifiant (le reste est une variante d'affichage)
    const path = u.pathname;
    const at = path.indexOf(id);
    return `${u.origin}${path.slice(0, at + id.length)}`;
  }

  // Domaines autorisés pour rouvrir un lien enregistré (reprise) : https et site de la plateforme
  const DOMAINS = {
    netflix: ['netflix.com'],
    prime: ['primevideo.com', 'amazon.fr', 'amazon.com', 'amazon.co.uk', 'amazon.de'],
    disney: ['disneyplus.com'],
    crunchyroll: ['crunchyroll.com'],
  };
  function linkAllowed(site, link) {
    let u;
    try {
      u = new URL(link);
    } catch {
      return false;
    }
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return false;
    return (DOMAINS[site] || []).some((d) => u.hostname === d || u.hostname.endsWith(`.${d}`));
  }

  // Prime garde la même adresse pour tous les épisodes d'une saison : l'épisode s'ajoute à l'id
  function contentId(site, id, meta = {}) {
    if (site === 'prime' && meta.episode != null) return `prime:${id}-s${meta.season ?? 0}e${meta.episode}`;
    return `${site}:${id}`;
  }

  // « S3, ép. 1 », « S1:É1 », « Saison 2 Épisode 3 », « S1 E4 », « E12 - Titre »
  const SEASON_EP = /(?:^|[^\p{L}])(?:S|Saison|Season)\s*(\d{1,3})\s*[,:.·-]?\s*(?:É|E|Ép|Ep|Épisode|Episode)\.?\s*(\d{1,4})(?!\d)/iu;
  const EP_ONLY = /(?:^|[^\p{L}])(?:É|E|Ép|Ep|Épisode|Episode)\.?\s*(\d{1,4})(?!\d)/iu;
  function parseEpisode(text) {
    const s = String(text || '');
    let m = s.match(SEASON_EP);
    if (m) return { season: Number(m[1]), episode: Number(m[2]), rest: clean(s.replace(m[0], ' ')) };
    m = s.match(EP_ONLY);
    if (m) return { season: null, episode: Number(m[1]), rest: clean(s.replace(m[0], ' ')) };
    return null;
  }
  const clean = (s) => s.replace(/^[\s·:,.\-–—]+|[\s·:,.\-–—]+$/g, '').replace(/\s+/g, ' ').trim();

  // Titre principal + sous-titre du lecteur → métadonnées. Rien n'est deviné : sans marqueur
  // d'épisode, le type reste inconnu (un film n'est affirmé que par l'API de la plateforme).
  function fromParts(main, sub) {
    main = clean(String(main || ''));
    sub = clean(String(sub || ''));
    const ep = parseEpisode(sub) || parseEpisode(main);
    if (ep && main && !parseEpisode(main)) {
      const out = { seriesTitle: main.slice(0, 200), episode: ep.episode, mediaType: 'episode' };
      if (ep.season != null) out.season = ep.season;
      if (ep.rest) out.title = ep.rest.slice(0, 200);
      return out;
    }
    const title = main || sub;
    return title ? { title: title.slice(0, 200) } : {};
  }

  // État de suivi d'un contenu
  const initial = () => ({ watched: 0, started: false, lastKind: null, lastPos: 0, lastAt: 0 });

  // Événement à envoyer pour cet échantillon { position, duration, paused, ended, now }, ou null
  function decide(st, s) {
    if (!st.started) return st.watched >= MIN_WATCHED && !s.paused ? 'play' : null;
    if (s.ended) return st.lastKind === 'ended' ? null : 'ended';
    if (s.paused) return st.lastKind === 'pause' || st.lastKind === 'ended' ? null : 'pause';
    if (st.lastKind === 'pause' || st.lastKind === 'ended') return 'play';
    const moved = Math.abs(s.position - st.lastPos);
    if (moved < MIN_MOVE) return null;
    if (s.now - st.lastAt >= PROGRESS_EVERY || (s.duration > 0 && moved >= s.duration * PROGRESS_RATIO)) return 'progress';
    return null;
  }

  function sent(st, kind, s) {
    st.started = true;
    st.lastKind = kind;
    st.lastPos = s.position;
    st.lastAt = s.now;
  }

  // Dernier point à la fermeture ou au changement de contenu : seulement si quelque chose a bougé
  const needsFinal = (st, s) => st.started && st.lastKind !== 'ended' && Math.abs(s.position - st.lastPos) >= 1;

  return { SITES, MIN_WATCHED, pageId, linkFor, linkAllowed, contentId, parseEpisode, fromParts, initial, decide, sent, needsFinal };
})();
