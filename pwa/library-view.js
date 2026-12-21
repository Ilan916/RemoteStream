// Vue de la bibliothèque à partir des lignes du compte (table watch_entries) : mêmes règles que
// server/library/store.js (library()), pour que l'Accueil s'affiche pareil en local et en compte.
// « var » + fonctions pures : chargé tel quel par la PWA et par les tests (server/tests).
var LibraryView = (() => {
  const time = (v) => (typeof v === 'number' ? v : Date.parse(v) || 0);
  const num = (v) => (v === null || v === undefined ? null : Number(v));

  // Ligne de la base (snake_case) → entrée utilisée par l'interface
  function fromRow(r) {
    return {
      id: r.id,
      contentId: r.content_id,
      platform: r.platform,
      type: r.type,
      title: r.title,
      seriesTitle: r.series_title,
      seriesKey: r.series_key,
      season: r.season,
      episode: r.episode,
      position: num(r.position),
      duration: num(r.duration),
      status: r.status,
      link: r.link,
      tmdb: r.tmdb,
      poster: r.poster,
      backdrop: r.backdrop,
      lastWatchedAt: time(r.last_watched_at),
    };
  }

  const groupOf = (e) => e.seriesKey || e.contentId;
  const byRecent = (a, b) => b.lastWatchedAt - a.lastWatchedAt;

  // Série terminée : le dernier épisode de la dernière saison connue (TMDB) a été vu en entier
  function seriesStatus(eps) {
    const withSeasons = eps.find((e) => e.tmdb && e.tmdb.lastSeason);
    const tm = withSeasons && withSeasons.tmdb;
    if (!tm) return 'in_progress';
    return eps.some((e) => e.status === 'completed' && e.season === tm.lastSeason && e.episode === tm.lastEpisode)
      ? 'completed' : 'in_progress';
  }

  function seriesSummary(eps) {
    const sorted = [...eps].sort(byRecent);
    const last = sorted[0];
    const first = (k) => (sorted.find((e) => e[k]) || {})[k] || null;
    return {
      seriesKey: last.seriesKey,
      seriesTitle: last.seriesTitle,
      platform: last.platform,
      tmdb: first('tmdb'),
      poster: first('poster'),
      backdrop: first('backdrop'),
      lastWatchedAt: last.lastWatchedAt,
      episodesWatched: eps.length,
      status: seriesStatus(eps),
      last,
    };
  }

  function build(entries, trackingSince) {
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
      .slice(0, 20);
    const series = [...groups.values()].filter((g) => !!g[0].seriesKey).map(seriesSummary).sort(byRecent);
    // Suivi depuis : la création du compte, ou plus tôt si un historique local a été importé
    const oldest = entries.reduce((m, e) => Math.min(m, e.lastWatchedAt || m), time(trackingSince) || Date.now());
    return {
      trackingSince: oldest,
      resume,
      watchlist: [],
      seriesInProgress: series.filter((s) => s.status === 'in_progress'),
      moviesWatched: entries.filter((e) => e.type === 'movie' && e.status === 'completed').sort(byRecent),
      seriesCompleted: series.filter((s) => s.status === 'completed'),
    };
  }

  return { fromRow, build };
})();

// Module CommonJS (appli mobile, via Metro) ; sans effet dans la PWA et les tests (vm)
if (typeof module !== 'undefined' && module.exports) module.exports = LibraryView;
