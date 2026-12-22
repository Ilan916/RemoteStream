// « Ce soir » : poids des genres et choix de la plateforme de lancement (fonctions pures,
// testées par tests/discover.test.mjs).
// Genres TMDB : les séries ont quelques identifiants à elles ; on raisonne en genres « film »
// et on convertit au moment de demander des séries.
export type Decision = 'like' | 'pass' | 'seen';
export type SwipeRow = { decision: Decision; genres: number[] };

const TV_TO_MOVIE: Record<number, number[]> = { 10759: [28, 12], 10765: [878, 14], 10768: [10752] };
const MOVIE_TO_TV: Record<number, number> = { 28: 10759, 12: 10759, 878: 10765, 14: 10765, 10752: 10768, 53: 9648 };

/** Genres d'une carte ramenés aux genres « film » (Action & Aventure → Action, Aventure). */
export const asMovieGenres = (ids: number[]) => [...new Set(ids.flatMap((g) => TV_TO_MOVIE[g] ?? [g]))];

/** Genres à demander pour des séries (Action → Action & Aventure), sans doublon. */
export const forType = (ids: number[], type: 'movie' | 'tv') =>
  (type === 'movie' ? ids : [...new Set(ids.map((g) => MOVIE_TO_TV[g] ?? g))]);

/**
 * Poids : genre préféré du profil +3, swipe « ça me tente » +2, titre noté 4 étoiles ou plus +2,
 * « pas pour moi » −1 (« déjà vu » ne dit rien du goût).
 */
export function genreWeights(favorites: number[], swipes: SwipeRow[], likedGenres: number[][] = []) {
  const w = new Map<number, number>();
  const add = (ids: number[], n: number) => { for (const g of asMovieGenres(ids)) w.set(g, (w.get(g) ?? 0) + n); };
  add(favorites, 3);
  for (const s of swipes) if (s.decision === 'like') add(s.genres, 2); else if (s.decision === 'pass') add(s.genres, -1);
  for (const g of likedGenres) add(g, 2);
  return w;
}

/** Les n genres au poids le plus fort (strictement positif), du plus fort au plus faible. */
export const topGenres = (w: Map<number, number>, n = 3) =>
  [...w].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, n).map(([g]) => g);

type P = { service: string | null; kind: string };
/** Où lancer : une de mes plateformes prises en charge, offre incluse d'abord (null : aucune). */
export function launchProvider<T extends P>(list: T[] | undefined, mine: string[], supported: (s: string | null) => boolean) {
  const ok = (list ?? []).filter((p) => p.service && mine.includes(p.service) && supported(p.service));
  return ok.find((p) => p.kind === 'abonnement') ?? ok.find((p) => p.kind === 'gratuit') ?? ok[0] ?? null;
}
