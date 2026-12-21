// Tuile d'une plateforme : pastille à sa couleur et son nom. Ouvre la plateforme sur l'ordinateur.
import { Pressable, StyleSheet, View } from 'react-native';

import Icon from '@/components/Icon';
import { AppText } from '@/components/ui';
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
      <View style={[styles.badge, { backgroundColor: all ? colors.brandSoft : svc?.color ?? colors.surface3 }]}>
        {all ? <Icon name="grid" size={18} color={colors.tint} /> : <AppText variant="headline" color="#FFFFFF">{name.charAt(0)}</AppText>}
      </View>
      <AppText variant="caption" numberOfLines={1} center style={styles.bold}>{name}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: { width: 84, alignItems: 'center', gap: space.xxs, paddingVertical: space.xs, borderRadius: radius.md },
  badge: { width: 52, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  bold: { fontWeight: '600' },
});
