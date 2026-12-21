// Mini-lecteur fixé au-dessus de la barre d'onglets (NativeTabs.BottomAccessory).
// Socle : état « aucun ordinateur associé ». Le pilotage arrive avec l'étape Lecteur.
// Deux instances peuvent exister (placement normal / « inline ») : aucun état local ici.
import { Pressable, StyleSheet, View } from 'react-native';

import Icon from '@/components/Icon';
import { AppText } from '@/components/ui';
import { t } from '@/i18n';
import { colors, space } from '@/theme/tokens';

export default function MiniPlayer({ inline = false, onPress }: { inline?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t('player.noComputer')}. ${t('player.pairHint')}`}
      accessibilityHint={t('player.open')}
      onPress={onPress}
      style={({ pressed }) => [styles.root, pressed && { opacity: 0.7 }]}>
      <View style={styles.icon}><Icon name="computer" size={18} color={colors.tint} /></View>
      <View style={styles.main}>
        <AppText variant="subhead" numberOfLines={1} style={{ fontWeight: '600' }}>{t('player.noComputer')}</AppText>
        {!inline && <AppText variant="footnote" color={colors.textSecondary} numberOfLines={1}>{t('player.pairHint')}</AppText>}
      </View>
      <Icon name="chevronRight" size={14} color={colors.textTertiary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, minHeight: 44 },
  icon: { width: 32, height: 32, borderRadius: 9, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  main: { flex: 1 },
});
