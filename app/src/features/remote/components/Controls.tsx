// Petits boutons du lecteur : bouton rond (pavé, transport) et tuile (passer, épisode suivant…).
import { Pressable, StyleSheet } from 'react-native';

import Icon, { type IconName } from '@/components/Icon';
import { AppText } from '@/components/ui';
import { colors, radius, space } from '@/theme/tokens';

export function RoundButton({ icon, label, onPress, size = 56, iconSize = 22, disabled, primary }: {
  icon: IconName; label: string; onPress: () => void; size?: number; iconSize?: number; disabled?: boolean; primary?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.round,
        { width: size, height: size, borderRadius: size / 2 },
        primary && { backgroundColor: colors.brand },
        pressed && { opacity: 0.6, transform: [{ scale: 0.96 }] },
        disabled && { opacity: 0.4 },
      ]}>
      <Icon name={icon} size={iconSize} color={primary ? colors.onBrand : colors.text} />
    </Pressable>
  );
}

export function Tile({ icon, label, onPress, disabled }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.tile, pressed && { backgroundColor: colors.surface3 }, disabled && { opacity: 0.4 }]}>
      <Icon name={icon} size={22} color={colors.text} />
      <AppText variant="caption" center numberOfLines={2} style={styles.bold}>{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  round: { backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  tile: {
    flex: 1, minHeight: 76, borderRadius: radius.md, backgroundColor: colors.surface, alignItems: 'center',
    justifyContent: 'center', gap: space.xxs, padding: space.xs,
  },
  bold: { fontWeight: '600' },
});
