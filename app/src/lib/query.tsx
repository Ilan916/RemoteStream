// Cache des données du compte (TanStack Query) : rechargement au retour dans l'appli, et
// copie sur le téléphone (AsyncStorage) pour afficher l'Accueil et le profil hors ligne.
// Rien d'un compte précédent après une déconnexion : cache et copie sont effacés.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { focusManager, QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { useEffect, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { useSession } from '@/features/auth/session';
import { RECENT_SEARCHES_KEY } from '@/features/catalog/catalog';
import { DISMISSED_KEY } from '@/features/library/useReminders';

const WEEK = 7 * 24 * 3600_000;
// Données gardées hors ligne : Accueil, Bibliothèque et profil (pas la recherche ni l'historique complet)
const KEPT = new Set(['library', 'profile', 'settings', 'catalogPrefs', 'entitlement', 'libraryTitles', 'libraryTitle']);

export const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1, gcTime: WEEK } } });
const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: 'playremo.cache' });

export function QueryProvider({ children }: { children: ReactNode }) {
  const { session, ready } = useSession();
  const uid = session?.user.id;
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => focusManager.setFocused(s === 'active'));
    return () => sub.remove();
  }, []);
  // Déconnexion (et seulement une fois la session connue, pas au démarrage) : tout est effacé
  useEffect(() => {
    if (ready && !uid) {
      queryClient.clear();
      persister.removeClient();
      AsyncStorage.multiRemove([RECENT_SEARCHES_KEY, DISMISSED_KEY]).catch(() => {});
    }
  }, [ready, uid]);
  return (
    <PersistQueryClientProvider client={queryClient} persistOptions={{
      persister, maxAge: WEEK,
      dehydrateOptions: { shouldDehydrateQuery: (q) => q.state.status === 'success' && KEPT.has(String(q.queryKey[0])) },
    }}>
      {children}
    </PersistQueryClientProvider>
  );
}
