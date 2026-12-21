// Préférences catalogue du compte (profil) : mes plateformes et pays des offres.
// Sans plateformes choisies, l'Accueil montre les principales du catalogue.
import { useQuery } from '@tanstack/react-query';
import { getLocales } from 'expo-localization';

import { useSession } from '@/features/auth/session';
import { SERVICES } from '@/features/catalog/services';
import { supabase } from '@/lib/supabase';

export const FEATURED = Object.keys(SERVICES).filter((id) => SERVICES[id].featured);
const localRegion = () => (getLocales()[0]?.regionCode || 'FR').toUpperCase();

export type CatalogPrefs = { mine: string[]; shown: string[]; region: string };

export function useCatalogPrefs() {
  const uid = useSession().session?.user.id;
  return useQuery({
    queryKey: ['catalogPrefs', uid],
    enabled: !!uid,
    queryFn: async (): Promise<CatalogPrefs> => {
      const { data } = await supabase.from('profiles').select('favorite_platforms, catalog_region').maybeSingle();
      const mine = ((data?.favorite_platforms as string[] | null) ?? []).filter((id) => SERVICES[id]);
      const region = /^[A-Z]{2}$/.test(data?.catalog_region ?? '') ? (data!.catalog_region as string) : localRegion();
      return { mine, shown: mine.length ? mine : FEATURED, region };
    },
  });
}
