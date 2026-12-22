// Données des rappels de l'Accueil, calculés à l'ouverture : « où regarder » des titres À voir (requête
// partagée avec la Recherche) et nombre de saisons des séries vues (cache partagé avec la fiche d'un titre).
// Les rappels masqués sont gardés sur le téléphone (effacés à la déconnexion, voir lib/query).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueries } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { fetchTitle, titleKey, useResultProviders, type SearchResult } from '@/features/catalog/catalog';
import { useCatalogPrefs } from '@/features/catalog/prefs';
import { availableReminders, pickReminders, seasonReminders } from '@/features/library/reminders';
import { useLibraryList } from '@/features/library/titles';
import { getLanguage } from '@/i18n';

export const DISMISSED_KEY = 'playremo.remindersDismissed';
const MAX_SERIES = 10;

export function useReminders() {
  const prefs = useCatalogPrefs().data;
  const watchlist = useLibraryList('watchlist').data ?? [];
  const watched = useLibraryList('watched').data ?? [];
  const lang = getLanguage().locale;

  const asResults = watchlist.slice(0, 24).map((t) => ({ type: t.tmdb_type, id: t.tmdb_id }) as SearchResult);
  const providers = useResultProviders(asResults.length ? asResults : undefined, prefs?.region).data;

  const series = watched.filter((t) => t.tmdb_type === 'tv' && t.seen_season).slice(0, MAX_SERIES);
  const seasons = useQueries({
    queries: series.map((t) => ({
      queryKey: titleKey('tv', t.tmdb_id, prefs?.region, lang),
      enabled: !!prefs?.region,
      staleTime: 12 * 3600_000,
      queryFn: () => fetchTitle('tv', t.tmdb_id, prefs!.region, lang),
    })),
  });
  const counts = Object.fromEntries(series.map((t, i) => [`tv:${t.tmdb_id}`, seasons[i]?.data?.seasons]));

  const [dismissed, setDismissed] = useState<string[]>([]);
  useEffect(() => {
    AsyncStorage.getItem(DISMISSED_KEY).then((v) => setDismissed(JSON.parse(v ?? '[]'))).catch(() => {});
  }, []);
  const dismiss = (key: string) => setDismissed((prev) => {
    const next = [key, ...prev].slice(0, 200);
    AsyncStorage.setItem(DISMISSED_KEY, JSON.stringify(next)).catch(() => {});
    return next;
  });

  const all = [...seasonReminders(series, counts), ...availableReminders(watchlist, providers, prefs?.mine ?? [])];
  return { reminders: pickReminders(all, dismissed), dismiss };
}
