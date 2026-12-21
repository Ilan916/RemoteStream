// Recherche universelle (socle) : arrive à l'étape Recherche.
import Screen from '@/components/Screen';
import { EmptyState } from '@/components/ui';
import { useI18n } from '@/i18n';

export default function Search() {
  const { t } = useI18n();
  return (
    <Screen title={t('search.title')}>
      <EmptyState icon="search" title={t('search.placeholder')} />
    </Screen>
  );
}
