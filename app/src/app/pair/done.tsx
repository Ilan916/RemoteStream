// Appairage réussi : nom de l'ordinateur et « Commencer ».
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Icon from '@/components/Icon';
import { AppText, Button } from '@/components/ui';
import { useI18n } from '@/i18n';
import { useRemote } from '@/features/remote/remote';
import { colors, radius, space } from '@/theme/tokens';

export default function PairDone() {
  const { t } = useI18n();
  const navigation = useNavigation();
  const { refresh } = useRemote();
  const insets = useSafeAreaInsets();
  const { name = '' } = useLocalSearchParams<{ name?: string }>();
  useEffect(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    refresh(); // le nouvel ordinateur devient celui qu'on pilote s'il n'y en avait pas
  }, [refresh]);
  return (
    <View style={[styles.root, { paddingBottom: insets.bottom + space.md }]}>
      <View style={styles.hero} accessibilityLiveRegion="polite">
        <View style={styles.art}><Icon name="checkCircle" size={56} color={colors.success} /></View>
        <AppText variant="title" center accessibilityRole="header">{t('pair.doneTitle')}</AppText>
        <AppText variant="body" color={colors.textSecondary} center>{t('pair.doneText', { name })}</AppText>
      </View>
      <Button title={t('pair.start')} onPress={() => navigation.getParent()?.goBack()} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, paddingHorizontal: space.lg },
  hero: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm },
  art: { width: 112, height: 112, borderRadius: radius.lg + 12, backgroundColor: 'rgba(52, 199, 89, 0.14)', alignItems: 'center', justifyContent: 'center', marginBottom: space.md },
});
