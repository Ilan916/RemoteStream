// Plateformes du compte (profil : favorite_platforms) ; à défaut, les principales du catalogue.
import { useQuery } from '@tanstack/react-query';

import { SERVICES } from '@/features/catalog/services';
import { useSession } from '@/features/auth/session';
import { supabase } from '@/lib/supabase';

export const FEATURED = Object.keys(SERVICES).filter((id) => SERVICES[id].featured);

export function useMyPlatforms() {
  const uid = useSession().session?.user.id;
  return useQuery({
    queryKey: ['myPlatforms', uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data } = await supabase.from('profiles').select('favorite_platforms').maybeSingle();
      const mine = ((data?.favorite_platforms as string[] | null) ?? []).filter((id) => SERVICES[id]);
      return mine.length ? mine : FEATURED;
    },
  });
}
