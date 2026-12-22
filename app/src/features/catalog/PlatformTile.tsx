// Tuile d'une plateforme (accès rapide de l'Accueil) : son logo et son nom. Ouvre la plateforme sur
// l'ordinateur. Les tuiles se partagent la largeur de la rangée.
import { Pressable, StyleSheet, View } from 'react-native';

import Icon from '@/components/Icon';
import { AppText } from '@/components/ui';
import PlatformBadge from '@/features/catalog/PlatformBadge';
import { SERVICES } from '@/features/catalog/services';
import { useI18n } from '@/i18n';
import { colors, radius, space } from '@/theme/tokens';

export default function PlatformTile({ id, onPress, all }: { id?: string; onPress: () => void; all?: boolean }) {
  const { t } = useI18n();
  const svc = id ? SERVICES[id] : undefined;
  const name = all ? t('home.all') : svc?.name ?? '';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={all ? t('home.allPlatforms') : t('home.openOn', { service: name })}
      style={({ pressed }) => [styles.tile, pressed && { backgroundColor: colors.surface3 }]}>
      {all || !id ? (
        <View style={[styles.badge, { backgroundColor: colors.brandSoft }]}><Icon name="grid" size={18} color={colors.tint} /></View>
      ) : <PlatformBadge id={id} size={52} />}
      <AppText variant="caption" numberOfLines={1} center style={styles.bold}>{name}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: { flex: 1, minWidth: 64, alignItems: 'center', gap: space.xxs, paddingVertical: space.xs, borderRadius: radius.md },
  badge: { width: 52, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  bold: { fontWeight: '600' },
});
