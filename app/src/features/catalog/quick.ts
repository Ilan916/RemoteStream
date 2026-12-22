// Accès rapide de l'Accueil : 4 plateformes épinglées (réglage du compte « app.quickPlatforms »).
// Sans choix, les 4 premières de « Mes plateformes », sinon les principales du catalogue.
import { useCatalogPrefs, FEATURED } from '@/features/catalog/prefs';
import { quickList, togglePin } from '@/features/catalog/quick-rules';
import { SERVICES } from '@/features/catalog/services';
import { useProfileActions, useSettings } from '@/features/profile/profile';

export function useQuickPlatforms() {
  const settings = useSettings().data;
  const prefs = useCatalogPrefs().data;
  const { saveSetting } = useProfileActions();
  const app = settings?.app ?? {};
  const ids = quickList(app.quickPlatforms, prefs?.mine ?? [], FEATURED, (id) => !!SERVICES[id]);
  /** Le premier toucher part de la liste affichée (le choix par défaut devient un choix explicite). */
  const toggle = (id: string) => {
    const next = togglePin(ids, id);
    if (next) saveSetting.mutate({ key: 'app', value: { ...app, quickPlatforms: next } });
    return next !== null;
  };
  return { ids, toggle, ready: !!settings && !!prefs };
}
