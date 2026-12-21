// Bibliothèque du compte (table watch_entries) : Accueil (Reprendre, En cours) et historique.
// La mise en forme reprend celle de la PWA (pwa/library-view.js) pour un affichage identique.
// Données mises en cache par TanStack Query, une clé par compte.
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { Entry } from '@/features/library/format';
import { useSession } from '@/features/auth/session';
import { supabase } from '@/lib/supabase';
import LibraryView from '../../../../pwa/library-view.js';

export type Library = { trackingSince: number; resume: Entry[]; counts: { movies: number; series: number; inProgress: number } };
const PAGE = 30;

const fromRows = (rows: unknown[]) => rows.map((r) => LibraryView.fromRow(r) as Entry);

// Affiches et images larges (TMDB) : complétées une fois par le serveur si des contenus n'en ont pas
let enrichAsked = false;
async function enrichOnce(entries: Entry[]) {
  if (enrichAsked || !entries.some((e) => !e.tmdb && (e.title || e.seriesTitle))) return false;
  enrichAsked = true;
  const { data } = await supabase.functions.invoke('enrich', { body: {} });
  return !!data?.updated;
}

async function fetchLibrary(): Promise<Library> {
  const [{ data: rows, error }, { data: prof }] = await Promise.all([
    supabase.from('watch_entries').select('*').is('deleted_at', null).order('last_watched_at', { ascending: false }).limit(500),
    supabase.from('profiles').select('created_at').maybeSingle(),
  ]);
  if (error) throw error;
  const entries = fromRows(rows ?? []);
  const built = LibraryView.build(entries, prof?.created_at);
  return {
    trackingSince: built.trackingSince,
    resume: built.resume,
    counts: { movies: built.moviesWatched.length, series: built.seriesInProgress.length + built.seriesCompleted.length, inProgress: built.resume.length },
  };
}

async function fetchHistoryPage(before: number | null) {
  let q = supabase.from('watch_entries').select('*').is('deleted_at', null).order('last_watched_at', { ascending: false }).limit(PAGE);
  if (before) q = q.lt('last_watched_at', new Date(before).toISOString());
  const { data, error } = await q;
  if (error) throw error;
  const entries = fromRows(data ?? []);
  return { entries, next: entries.length === PAGE ? entries[PAGE - 1].lastWatchedAt : null };
}

/** Accueil : Reprendre et En cours (les images manquantes sont complétées puis rechargées). */
export function useLibrary() {
  const uid = useSession().session?.user.id;
  const client = useQueryClient();
  return useQuery({
    queryKey: ['library', uid],
    enabled: !!uid,
    queryFn: async () => {
      const lib = await fetchLibrary();
      // Une fois les titres reconnus, la bibliothèque (remplie par la base) change aussi
      enrichOnce(lib.resume).then((updated) => {
        if (!updated) return;
        client.invalidateQueries({ queryKey: ['library', uid] });
        client.invalidateQueries({ queryKey: ['libraryTitles', uid] });
        client.invalidateQueries({ queryKey: ['libraryAsk', uid] });
      }).catch(() => {});
      return lib;
    },
  });
}

/** Historique complet, par pages de 30. */
export function useHistory() {
  const uid = useSession().session?.user.id;
  return useInfiniteQuery({
    queryKey: ['history', uid],
    enabled: !!uid,
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) => fetchHistoryPage(pageParam),
    getNextPageParam: (last) => last.next,
  });
}

/** Retirer un contenu, ou tout effacer ; l'Accueil et l'historique sont rechargés. */
export function useLibraryActions() {
  const uid = useSession().session?.user.id;
  const client = useQueryClient();
  const refresh = () => Promise.all([
    client.invalidateQueries({ queryKey: ['library', uid] }),
    client.invalidateQueries({ queryKey: ['history', uid] }),
  ]);
  const remove = useMutation({
    mutationFn: async (contentId: string) => {
      const { error } = await supabase.rpc('delete_watch_entry', { p_content_id: contentId });
      if (error) throw error;
    },
    onSuccess: refresh,
  });
  const clear = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('clear_watch_history');
      if (error) throw error;
    },
    onSuccess: refresh,
  });
  return { remove, clear };
}
