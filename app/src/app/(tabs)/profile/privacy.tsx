// Confidentialité : enregistrement de l'historique (pour tous les appareils), visibilité de
// l'activité (privée), et accès à la suppression du compte.
import { useRouter } from 'expo-router';

import Screen from '@/components/Screen';
import { AppText, ListRow, Section, ToggleRow } from '@/components/ui';
import { useProfileActions, useSettings } from '@/features/profile/profile';
import { useI18n } from '@/i18n';
import { colors, space } from '@/theme/tokens';

export default function Privacy() {
  const { t } = useI18n();
  const router = useRouter();
  const track = useSettings().data?.track_history ?? true;
  const { saveSetting } = useProfileActions();
  return (
    <Screen title={t('privacy.title')}>
      <Section footer={t('privacy.recordSub')}>
        <ToggleRow icon="history" title={t('privacy.record')} value={track} onChange={(v) => saveSetting.mutate({ key: 'track_history', value: v })} />
      </Section>
      <Section footer={t('privacy.visibilitySub')}>
        <ListRow icon="eyeOff" title={t('privacy.visibility')} right={<AppText variant="body" color={colors.textSecondary}>{t('privacy.visibilityPrivate')}</AppText>} />
      </Section>
      <AppText variant="footnote" color={colors.textSecondary} style={{ marginTop: space.lg, marginHorizontal: space.md }}>{t('privacy.note')}</AppText>
      <Section>
        <ListRow icon="trash" title={t('privacy.deleteAccount')} destructive chevron onPress={() => router.push('/profile/delete-account')} />
      </Section>
    </Screen>
  );
}
