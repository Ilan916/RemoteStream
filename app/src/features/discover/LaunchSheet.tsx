// Après « Ça me tente » : lancer tout de suite sur l'ordinateur (une de mes plateformes), ou garder
// pour plus tard (liste À voir). Feuille en bas d'écran, fermable par « Annuler » ou en touchant le fond.
import { Image } from 'expo-image';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText, Button } from '@/components/ui';
import { serviceName } from '@/features/catalog/services';
import type { Card } from '@/features/discover/deck';
import { useI18n } from '@/i18n';
import { colors, radius, space } from '@/theme/tokens';

export default function LaunchSheet({ card, service, loading, onLaunch, onLater, onCancel }: {
  card: Card | null; service: string | null; loading: boolean;
  onLaunch: () => void; onLater: () => void; onCancel: () => void;
}) {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={!!card} transparent animationType="slide" onRequestClose={onCancel}>
      <Pressable style={styles.scrim} onPress={onCancel} accessibilityRole="button" accessibilityLabel={t('common.cancel')} />
      {card && (
        <View style={[styles.sheet, { paddingBottom: insets.bottom + space.md }]} accessibilityViewIsModal>
          <View style={styles.head}>
            <Image source={card.poster} style={styles.poster} contentFit="cover" accessibilityIgnoresInvertColors />
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="footnote" color={colors.textSecondary}>{t('tonight.sheetTitle')}</AppText>
              <AppText variant="headline" numberOfLines={2}>{card.title}</AppText>
              {!!card.year && <AppText variant="subhead" color={colors.textSecondary}>{card.year}</AppText>}
            </View>
          </View>
          {service || loading ? (
            <Button icon="play" title={service ? t('tonight.launchOn', { service: serviceName(service) }) : ''} loading={loading} onPress={onLaunch} />
          ) : (
            <AppText variant="subhead" color={colors.textSecondary}>{t('tonight.notOnMine')}</AppText>
          )}
          <Button kind="secondary" icon="bookmark" title={t('tonight.later')} accessibilityHint={t('tonight.laterHint')} onPress={onLater} />
          <Button kind="plain" title={t('common.cancel')} onPress={onCancel} />
        </View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim },
  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0, gap: space.sm, padding: space.md,
    backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.xs },
  poster: { width: 56, height: 84, borderRadius: radius.sm, backgroundColor: colors.surface2 },
});
