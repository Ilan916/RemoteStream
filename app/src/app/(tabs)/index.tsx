// Accueil (socle) : état vide ; Reprendre et En cours arrivent à l'étape Accueil.
import Screen from '@/components/Screen';
import { EmptyState } from '@/components/ui';
import { useI18n } from '@/i18n';

export default function Home() {
  const { t } = useI18n();
  return (
    <Screen title={t('home.title')}>
      <EmptyState icon="clock" title={t('home.emptyTitle')} text={t('home.emptyText')} />
    </Screen>
  );
}
