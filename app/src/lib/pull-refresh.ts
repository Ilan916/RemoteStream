// « Tirer pour actualiser » : l'indicateur ne tourne que pour un geste de l'utilisateur, pas pendant
// les rechargements en arrière-plan (retour sur l'onglet, nouvelles données), qui décaleraient l'écran.
import { useState } from 'react';

export function usePullRefresh(refetch: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = () => {
    setRefreshing(true);
    refetch().finally(() => setRefreshing(false));
  };
  return { refreshing, onRefresh };
}
