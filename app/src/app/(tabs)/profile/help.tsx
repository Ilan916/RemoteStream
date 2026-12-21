// Aide : mode d'emploi court de la télécommande et des autres fonctions.
import { StyleSheet, View } from 'react-native';

import Icon, { type IconName } from '@/components/Icon';
import Screen from '@/components/Screen';
import { AppText } from '@/components/ui';
import { useI18n } from '@/i18n';
import { colors, radius, space } from '@/theme/tokens';

const BLOCKS: { icon: IconName; title: string; lines: string[] }[] = [
  { icon: 'remote', title: 'help.remoteTitle', lines: ['help.pad', 'help.back', 'help.search'] },
  { icon: 'play', title: 'help.playTitle', lines: ['help.play', 'help.tracks'] },
  { icon: 'search', title: 'help.findTitle', lines: ['help.find'] },
  { icon: 'history', title: 'help.resumeTitle', lines: ['help.resume'] },
  { icon: 'warning', title: 'help.troubleTitle', lines: ['help.trouble'] },
];

export default function Help() {
  const { t } = useI18n();
  return (
    <Screen title={t('help.title')}>
      <AppText variant="body" color={colors.textSecondary} style={styles.intro}>{t('help.intro')}</AppText>
      {BLOCKS.map((b) => (
        <View key={b.title} style={styles.card}>
          <View style={styles.head}>
            <View style={styles.icon}><Icon name={b.icon} size={18} color={colors.tint} /></View>
            <AppText variant="headline" accessibilityRole="header">{t(b.title)}</AppText>
          </View>
          {b.lines.map((l) => <AppText key={l} variant="body" color={colors.textSecondary}>{t(l)}</AppText>)}
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { marginTop: space.xs, marginBottom: space.sm },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.md, gap: space.xs, marginTop: space.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  icon: { width: 32, height: 32, borderRadius: 9, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
});
