// Recherche universelle par l'Edge Function « catalog » (TMDB) : résultats, plateformes de
// chaque résultat (par lots de 8) et fiche d'un titre. Mêmes réponses que la PWA.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';
import { useCallback, useEffect, useState } from 'react';

import type { Provider } from '@/features/catalog/providers';
import { getLanguage } from '@/i18n';
import { supabase } from '@/lib/supabase';

export type MediaType = 'movie' | 'tv';
export type SearchResult = { id: number; type: MediaType; title: string; year: string; poster: string | null; backdrop: string | null };
export type Person = { name: string; role: string; photo: string | null };
export type Title = SearchResult & {
  overview: string; genres: string[]; runtime: number | null; seasons: number | null;
  cast: Person[]; directors: string[]; providers: Provider[];
};
export type CatalogErrorCode = 'no_key' | 'quota' | 'rate_limited' | 'timeout' | 'provider_down' | 'offline' | 'not_found';
export class CatalogError extends Error {
  constructor(public code: CatalogErrorCode) { super(code); }
}

export const keyOf = (r: { type: MediaType; id: number }) => `${r.type}:${r.id}`;

export async function call<T>(path: string, params: Record<string, string>): Promise<T> {
  const qs = new URLSearchParams(params).toString();
  const { data, error } = await supabase.functions.invoke(`catalog/${path}?${qs}`, { method: 'GET' });
  if (!error) return data as T;
  if (error instanceof FunctionsFetchError) throw new CatalogError('offline');
  if (error instanceof FunctionsHttpError) {
    const body = await error.context.json().catch(() => ({}));
    throw new CatalogError((body?.error as CatalogErrorCode) || 'provider_down');
  }
  throw new CatalogError('provider_down');
}

/** Résultats d'une recherche (au moins 2 caractères) ; les précédents restent affichés pendant le chargement. */
export function useCatalogSearch(q: string, type: MediaType | null) {
  const lang = getLanguage().locale;
  return useQuery({
    queryKey: ['catalogSearch', q.toLowerCase(), type, lang],
    enabled: q.length >= 2,
    placeholderData: keepPreviousData,
    staleTime: 10 * 60_000,
    queryFn: () => call<{ results: SearchResult[] }>('search', { q, lang, ...(type ? { type } : {}) })
      .then((d) => (d.results ?? []).filter((r) => r && r.id != null)),
  });
}

/** Plateformes des résultats affichés, par lots de 8 (null : inconnues après un échec). */
export function useResultProviders(results: SearchResult[] | undefined, region: string | undefined) {
  const ids = (results ?? []).map(keyOf);
  return useQuery({
    queryKey: ['catalogProviders', region, ids.join(',')],
    enabled: !!region && ids.length > 0,
    staleTime: 60 * 60_000,
    queryFn: async () => {
      const out: Record<string, Provider[] | null> = {};
      for (let i = 0; i < ids.length; i += 8) {
        const chunk = ids.slice(i, i + 8);
        try {
          const d = await call<{ providers: Record<string, Provider[] | null> }>('providers', { ids: chunk.join(','), region: region! });
          for (const k of chunk) out[k] = Array.isArray(d.providers?.[k]) ? d.providers[k] : [];
        } catch {
          for (const k of chunk) out[k] = null;
        }
      }
      return out;
    },
  });
}

export const titleKey = (type: MediaType, id: number, region: string | undefined, lang: string) => ['catalogTitle', type, id, region, lang];
export const fetchTitle = (type: MediaType, id: number, region: string, lang: string) =>
  call<Title>(`title/${type}/${id}`, { region, lang });

/** Fiche complète : résumé, genres, casting, réalisation et « Regarder sur ». */
export function useTitle(type: MediaType, id: number, region: string | undefined) {
  const lang = getLanguage().locale;
  return useQuery({
    queryKey: titleKey(type, id, region, lang),
    enabled: !!region && Number.isInteger(id),
    staleTime: 60 * 60_000,
    queryFn: () => fetchTitle(type, id, region!, lang),
  });
}

// ---------- Recherches récentes (sur ce téléphone) ----------
export const RECENT_SEARCHES_KEY = 'playremo.catalogRecent'; // effacé à la déconnexion (lib/query)
export function useRecentSearches() {
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    AsyncStorage.getItem(RECENT_SEARCHES_KEY).then((v) => setRecent(JSON.parse(v ?? '[]'))).catch(() => {});
  }, []);
  const save = (list: string[]) => {
    setRecent(list);
    AsyncStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(list)).catch(() => {});
  };
  const add = useCallback((q: string) => setRecent((prev) => {
    const list = [q, ...prev.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 8);
    AsyncStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(list)).catch(() => {});
    return list;
  }), []);
  return { recent, add, clear: () => save([]) };
}
