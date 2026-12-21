// Choix du mode du lecteur : Télécommande ou Lecture.
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui';
import { useI18n } from '@/i18n';
import { colors, radius, space } from '@/theme/tokens';

export type Mode = 'remote' | 'play';

export default function ModeSwitch({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  const { t } = useI18n();
  const items: [Mode, string][] = [['remote', t('player.remote')], ['play', t('player.playback')]];
  return (
    <View style={styles.segment} accessibilityRole="tablist">
      {items.map(([m, label]) => (
        <Pressable
          key={m}
          onPress={() => onChange(m)}
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === m }}
          style={[styles.item, mode === m && styles.on]}>
          <AppText variant="subhead" color={mode === m ? colors.text : colors.textSecondary} style={styles.bold}>{label}</AppText>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  segment: { flexDirection: 'row', margin: space.md, marginBottom: 0, padding: 3, borderRadius: radius.sm, backgroundColor: colors.surface },
  item: { flex: 1, minHeight: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm - 3 },
  on: { backgroundColor: colors.surface3 },
  bold: { fontWeight: '600' },
});
