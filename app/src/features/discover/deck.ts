// « Ce soir » : paquet de cartes (route discover du catalogue), goûts (genres pondérés), swipes
// enregistrés et mesure d'usage. Le paquet exclut côté serveur la Bibliothèque et les swipes passés ;
// les swipes de la séance sont retirés ici, sans recharger.
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { useSession } from '@/features/auth/session';
import { call, type MediaType } from '@/features/catalog/catalog';
import { useCatalogPrefs } from '@/features/catalog/prefs';
import { forType, genreWeights, topGenres, type Decision, type SwipeRow } from '@/features/discover/weights';
import { useProfile } from '@/features/profile/profile';
import { getLanguage } from '@/i18n';
import { supabase } from '@/lib/supabase';

export type Card = {
  id: number; type: MediaType; title: string; year: string; poster: string | null; backdrop: string | null;
  overview: string; genreIds: number[]; rating: number | null;
};
export type Filters = { type: MediaType; short: boolean; genre: number | null };
type Page = { results: Card[]; nextPage: number | null };

/**
 * Genres à privilégier : choisis dans le profil + swipes passés. Lu une fois par ouverture de l'appli
 * (pas après chaque swipe), pour que le paquet en cours ne se recharge pas sous le doigt.
 */
export function useTasteGenres() {
  const uid = useSession().session?.user.id;
  const favorites = useProfile().data?.favorite_genres;
  const swipes = useQuery({
    queryKey: ['swipesTaste', uid],
    enabled: !!uid,
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase.from('swipes').select('decision, genres')
        .order('created_at', { ascending: false }).limit(300);
      if (error) throw error;
      return (data ?? []) as SwipeRow[];
    },
  });
  if (favorites === undefined || (!swipes.data && !swipes.isError)) return undefined;
  return topGenres(genreWeights(favorites, swipes.data ?? []));
}

export function useDeck(f: Filters) {
  const uid = useSession().session?.user.id;
  const prefs = useCatalogPrefs().data;
  const taste = useTasteGenres();
  const lang = getLanguage().locale;
  const genres = forType(f.genre ? [f.genre] : taste ?? [], f.type).join(',');
  const services = (prefs?.mine ?? []).join(',');
  return useInfiniteQuery({
    queryKey: ['discover', uid, f.type, f.short, genres, services, prefs?.region, lang],
    enabled: !!prefs && !!services && (taste !== undefined || !!f.genre),
    staleTime: 30 * 60_000,
    initialPageParam: 1,
    getNextPageParam: (last: Page) => last.nextPage ?? undefined,
    queryFn: ({ pageParam }) => call<Page>('discover', {
      type: f.type, services, genres, short: f.short ? '1' : '0', page: String(pageParam), region: prefs!.region, lang,
    }),
  });
}

export const cardKey = (c: { type: MediaType; id: number }) => `${c.type}:${c.id}`;

/** Une décision par titre (la dernière l'emporte) ; « retour » l'efface. */
export async function recordSwipe(uid: string, c: Card, decision: Decision) {
  const { error } = await supabase.from('swipes').upsert(
    { user_id: uid, tmdb_type: c.type, tmdb_id: c.id, decision, genres: c.genreIds.slice(0, 12), created_at: new Date().toISOString() },
    { onConflict: 'user_id,tmdb_type,tmdb_id' });
  if (error) throw error;
}
export async function undoSwipe(c: Card) {
  const { error } = await supabase.from('swipes').delete().eq('tmdb_type', c.type).eq('tmdb_id', c.id);
  if (error) throw error;
}

/** Mesure d'usage, sans attendre ni gêner : une erreur réseau est simplement ignorée. */
export function track(name: string, props: Record<string, string | number | boolean | null> = {}) {
  supabase.from('analytics_events').insert({ name, props }).then(() => {}, () => {});
}
