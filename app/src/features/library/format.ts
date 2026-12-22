// Libellés de la bibliothèque (fonctions pures, testées dans tests/) : mêmes règles que la PWA.
// Le traducteur est passé en paramètre.
type T = (key: string, params?: Record<string, string | number>) => string;

export type Entry = {
  id: string; contentId: string; platform: string; type: 'movie' | 'episode' | null;
  title: string | null; seriesTitle: string | null; seriesKey: string | null;
  season: number | null; episode: number | null; position: number | null; duration: number | null;
  status: 'started' | 'in_progress' | 'completed' | null; link: string | null;
  tmdb: { lastSeason?: number; lastEpisode?: number; unmatched?: boolean } | null; poster: string | null; backdrop: string | null;
  lastWatchedAt: number;
};

export const mainTitle = (e: Entry, t: T) => e.seriesTitle || e.title || t('common.untitled');

/** « S2 · E4 » sous les affiches. */
export function episodeShort(e: Entry, t: T) {
  if (e.episode == null) return '';
  return e.season != null ? t('home.seasonEpisode', { s: e.season, e: e.episode }) : t('home.episodeOnly', { e: e.episode });
}

/** « Saison 2 · Épisode 4 » (ou « Film ») sur la carte principale. */
export function episodeLong(e: Entry, t: T) {
  if (e.episode == null) return e.type === 'movie' ? t('common.movie') : '';
  return e.season != null ? t('home.seasonEpisodeLong', { s: e.season, e: e.episode }) : t('home.episodeLong', { e: e.episode });
}

/** Avancement entre 0 et 1 (0 si la durée est inconnue). */
export const progressOf = (e: Entry) => (e.duration && e.duration > 0 && e.position != null ? Math.min(1, e.position / e.duration) : 0);

/** Temps restant si la durée est connue, sinon null (on affiche alors la date). */
export function remaining(e: Entry, t: T) {
  if (!(e.duration && e.duration > 0) || e.position == null) return null;
  const min = Math.max(1, Math.round((e.duration - e.position) / 60));
  if (min >= 60) return t('home.remainingHours', { h: Math.floor(min / 60), m: String(min % 60).padStart(2, '0') });
  return t(min === 1 ? 'home.remainingMinOne' : 'home.remainingMin', { count: min });
}
