// Corriger le titre reconnu (fonction relink_title) : depuis l'historique (visionnage non reconnu)
// ou depuis la fiche d'un titre de la bibliothèque (mauvais titre). Tout ce qui en dépend est rechargé.
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useSession } from '@/features/auth/session';
import type { SearchResult } from '@/features/catalog/catalog';
import { supabase } from '@/lib/supabase';

export type RelinkFrom = { contentId: string } | { type: 'movie' | 'tv'; id: number };

export function useRelink() {
  const uid = useSession().session?.user.id;
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ from, to }: { from: RelinkFrom; to: SearchResult }) => {
      const { error } = await supabase.rpc('relink_title', {
        p_to: { type: to.type, id: to.id, title: to.title, year: to.year || null, poster: to.poster, backdrop: to.backdrop },
        p_content_id: 'contentId' in from ? from.contentId : null,
        p_from_type: 'type' in from ? from.type : null,
        p_from_id: 'id' in from ? from.id : null,
      });
      if (error) throw error;
    },
    onSuccess: () => Promise.all(['library', 'history', 'libraryTitles', 'libraryTitle', 'libraryAsk']
      .map((k) => client.invalidateQueries({ queryKey: [k, uid] }))),
  });
}
