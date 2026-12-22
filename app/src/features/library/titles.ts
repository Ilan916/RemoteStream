// Bibliothèque façon Letterboxd (table library_titles) : un titre TMDB par ligne, rangé dans
// Vus · En cours · À voir, avec note, coup de cœur, avis et date du dernier visionnage.
// Le suivi la remplit tout seul (déclencheur côté base) ; ces fonctions servent aux gestes de
// l'utilisateur. Écritures immédiates à l'écran (mise à jour optimiste), la base fait foi ensuite.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useSession } from '@/features/auth/session';
import type { MediaType } from '@/features/catalog/catalog';
import { supabase } from '@/lib/supabase';

export type ListStatus = 'watched' | 'watching' | 'watchlist';
export const LISTS: ListStatus[] = ['watched', 'watching', 'watchlist'];

export type LibraryTitle = {
  tmdb_type: MediaType; tmdb_id: number; status: ListStatus;
  rating: number | null; liked: boolean; review: string | null;
  title: string | null; year: string | null; poster: string | null; backdrop: string | null;
  last_watched_at: string | null; seen_season: number | null; ask_rating: boolean;
};
const COLUMNS = 'tmdb_type, tmdb_id, status, rating, liked, review, title, year, poster, backdrop, last_watched_at, seen_season, ask_rating';

/** Une liste (Vus, En cours ou À voir), la plus récente d'abord. */
export function useLibraryList(status: ListStatus) {
  const uid = useSession().session?.user.id;
  return useQuery({
    queryKey: ['libraryTitles', uid, status],
    enabled: !!uid,
    queryFn: async (): Promise<LibraryTitle[]> => {
      const { data, error } = await supabase.from('library_titles').select(COLUMNS)
        .eq('status', status).is('deleted_at', null)
        .order('last_watched_at', { ascending: false, nullsFirst: false }).order('updated_at', { ascending: false })
        .limit(1000);
      if (error) throw error;
      return (data ?? []) as LibraryTitle[];
    },
  });
}

/** Un titre de la bibliothèque (null s'il n'y est pas). */
export function useLibraryTitle(type: MediaType, id: number) {
  const uid = useSession().session?.user.id;
  return useQuery({
    queryKey: ['libraryTitle', uid, type, id],
    enabled: !!uid && Number.isInteger(id),
    queryFn: async (): Promise<LibraryTitle | null> => {
      const { data, error } = await supabase.from('library_titles').select(COLUMNS)
        .eq('tmdb_type', type).eq('tmdb_id', id).is('deleted_at', null).maybeSingle();
      if (error) throw error;
      return data as LibraryTitle | null;
    },
  });
}

export type TitlePatch = Partial<Omit<LibraryTitle, 'tmdb_type' | 'tmdb_id'>> & { deleted_at?: string | null };

/** Écriture d'un titre, aussi utilisée hors de la fiche (« Ce soir »). Voir useLibraryActions. */
export async function writeTitle(uid: string, type: MediaType, id: number, patch: TitlePatch, add?: boolean) {
  const updated_at = new Date().toISOString();
  // Ajout : insérer, ou faire revenir un titre retiré. Sinon simple modification : un « insert … on
  // conflict » vérifierait les colonnes obligatoires (la liste) avant de voir que le titre existe.
  const { error } = add
    ? await supabase.from('library_titles').upsert(
      // Un titre retiré revient vierge : ni note, ni coup de cœur, ni avis
      { user_id: uid, tmdb_type: type, tmdb_id: id, deleted_at: null, rating: null, liked: false, review: null, ask_rating: false, ...patch, updated_at },
      { onConflict: 'user_id,tmdb_type,tmdb_id' })
    : await supabase.from('library_titles').update({ ...patch, updated_at }).eq('tmdb_type', type).eq('tmdb_id', id);
  if (error) throw error;
}

/**
 * Modifier un titre (save.mutate({ patch })), ou l'ajouter (save.mutate({ patch, add: true }) avec sa liste
 * et ses informations d'affichage).
 * Un titre retiré auparavant revient avec ce qui est envoyé.
 */
export function useLibraryActions(type: MediaType, id: number) {
  const uid = useSession().session?.user.id;
  const client = useQueryClient();
  const key = ['libraryTitle', uid, type, id];

  const save = useMutation({
    mutationFn: ({ patch, add }: { patch: TitlePatch; add?: boolean }) => writeTitle(uid!, type, id, patch, add),
    onMutate: async ({ patch, add }) => {
      await client.cancelQueries({ queryKey: key });
      const before = client.getQueryData<LibraryTitle | null>(key);
      // Affichage immédiat : seul un ajout fait apparaître un titre qui n'est pas dans la bibliothèque
      if (!before && !add) return { before };
      client.setQueryData<LibraryTitle | null>(key, patch.deleted_at ? null : {
        tmdb_type: type, tmdb_id: id, status: 'watchlist', rating: null, liked: false, review: null, title: null, year: null,
        poster: null, backdrop: null, last_watched_at: null, seen_season: null, ask_rating: false, ...before, ...patch,
      } as LibraryTitle);
      return { before };
    },
    onError: (_e, _p, ctx) => client.setQueryData(key, ctx?.before ?? null),
    onSettled: () => Promise.all([
      client.invalidateQueries({ queryKey: key }),
      client.invalidateQueries({ queryKey: ['libraryTitles', uid] }),
      client.invalidateQueries({ queryKey: ['libraryAsk', uid] }),
    ]),
  });

  // Retirer : le titre disparaît avec sa note et son avis (l'historique de visionnage reste)
  const remove = () => save.mutateAsync({ patch: {
    deleted_at: new Date().toISOString(), rating: null, liked: false, review: null, ask_rating: false,
  } });
  return { save, remove };
}
