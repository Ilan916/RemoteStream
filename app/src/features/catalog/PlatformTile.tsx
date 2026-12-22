// Tuile d'une plateforme (accès rapide de l'Accueil) : son logo seul, sans nom (les logos sont connus ;
// VoiceOver lit « Ouvrir … sur l'ordinateur »). Ouvre la plateforme sur l'ordinateur. Les tuiles se
// partagent la largeur de la rangée.
import { Pressable, StyleSheet, View } from 'react-native';

import Icon from '@/components/Icon';
import PlatformBadge from '@/features/catalog/PlatformBadge';
import { SERVICES } from '@/features/catalog/services';
import { useI18n } from '@/i18n';
import { colors, space } from '@/theme/tokens';

const SIZE = 64;

export default function PlatformTile({ id, onPress, all }: { id?: string; onPress: () => void; all?: boolean }) {
  const { t } = useI18n();
  const name = id ? SERVICES[id]?.name ?? '' : '';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={all ? t('home.allPlatforms') : t('home.openOn', { service: name })}
      style={({ pressed }) => [styles.tile, pressed && { opacity: 0.7, transform: [{ scale: 0.96 }] }]}>
      {all || !id ? (
        <View style={styles.all}><Icon name="grid" size={24} color={colors.tint} /></View>
      ) : <PlatformBadge id={id} size={SIZE} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: { flex: 1, alignItems: 'center', paddingVertical: space.xs },
  all: {
    width: SIZE, height: SIZE, borderRadius: SIZE * 0.27, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.brandSoft,
  },
});
