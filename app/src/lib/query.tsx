// Cache des données du compte (TanStack Query) : rechargement au retour dans l'appli,
// et rien d'un compte précédent après une déconnexion.
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { useSession } from '@/features/auth/session';

export const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } });

export function QueryProvider({ children }: { children: ReactNode }) {
  const uid = useSession().session?.user.id;
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => focusManager.setFocused(s === 'active'));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!uid) queryClient.clear();
  }, [uid]);
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
