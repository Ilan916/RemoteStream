// Rappels de l'Accueil (fonctions pures, testées dans tests/library-titles.test.mjs) :
//  • un titre « À voir » inclus dans l'abonnement d'une de mes plateformes ;
//  • une nouvelle saison d'une série vue (plus de saisons que la dernière vue en entier).
import type { Provider } from '@/features/catalog/providers';

type Item = { tmdb_type: 'movie' | 'tv'; tmdb_id: number; title: string | null; poster: string | null; seen_season?: number | null };
export type Reminder = {
  key: string; kind: 'available' | 'season'; type: 'movie' | 'tv'; id: number;
  title: string; poster: string | null; service?: string; season?: number;
};

const INCLUDED = ['abonnement', 'gratuit'];
const keyOf = (t: Item) => `${t.tmdb_type}:${t.tmdb_id}`;

export function availableReminders(watchlist: Item[], providers: Record<string, Provider[] | null> | undefined, mine: string[]): Reminder[] {
  if (!providers || !mine.length) return [];
  return watchlist.flatMap((t) => {
    const p = (providers[keyOf(t)] ?? []).find((x) => !!x.service && mine.includes(x.service) && INCLUDED.includes(x.kind));
    return p ? [{ key: `avail:${keyOf(t)}:${p.service}`, kind: 'available' as const, type: t.tmdb_type, id: t.tmdb_id,
      title: t.title ?? '', poster: t.poster, service: p.service as string }] : [];
  });
}

export function seasonReminders(series: Item[], seasons: Record<string, number | null | undefined>): Reminder[] {
  return series.flatMap((t) => {
    const n = seasons[keyOf(t)];
    return t.tmdb_type === 'tv' && t.seen_season && n && n > t.seen_season
      ? [{ key: `season:${keyOf(t)}:${n}`, kind: 'season' as const, type: 'tv' as const, id: t.tmdb_id,
        title: t.title ?? '', poster: t.poster, season: t.seen_season + 1 }]
      : [];
  });
}

/** Les rappels à montrer : pas ceux qu'on a masqués, trois au plus. */
export const pickReminders = (all: Reminder[], dismissed: string[], max = 3) =>
  all.filter((r) => !dismissed.includes(r.key)).slice(0, max);
