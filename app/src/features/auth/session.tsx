// Session du compte, partagée par toute l'appli. « ready » passe à vrai une fois la session
// relue depuis le trousseau (l'écran de lancement reste affiché jusque-là).
import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { supabase } from '@/lib/supabase';

type SessionState = { session: Session | null; ready: boolean };
const SessionContext = createContext<SessionState>({ session: null, ready: false });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ session: null, ready: false });
  useEffect(() => {
    supabase.auth.getSession()
      .then(({ data }) => setState({ session: data.session, ready: true }))
      .catch(() => setState({ session: null, ready: true }));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setState({ session, ready: true }));
    return () => data.subscription.unsubscribe();
  }, []);
  return <SessionContext.Provider value={state}>{children}</SessionContext.Provider>;
}

export const useSession = () => useContext(SessionContext);
