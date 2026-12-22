// « Toutes les plateformes » : tout le catalogue, à ouvrir sur l'ordinateur. L'épingle range une
// plateforme dans l'accès rapide en haut de l'Accueil (4 au plus, dans l'ordre choisi).
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import Icon from '@/components/Icon';
import { AppText, Section, Separator } from '@/components/ui';
import PlatformBadge from '@/features/catalog/PlatformBadge';
import { useQuickPlatforms } from '@/features/catalog/quick';
import { QUICK_MAX } from '@/features/catalog/quick-rules';
import { SERVICES } from '@/features/catalog/services';
import { useOpenOnComputer } from '@/features/remote/open';
import { useI18n } from '@/i18n';
import { colors, space, touch } from '@/theme/tokens';

const IDS = Object.keys(SERVICES).sort((a, b) => SERVICES[a].name.localeCompare(SERVICES[b].name));

export default function Platforms() {
  const { t } = useI18n();
  const { openService } = useOpenOnComputer();
  const quick = useQuickPlatforms();
  const full = quick.ids.length >= QUICK_MAX;
  const others = IDS.filter((id) => !quick.ids.includes(id));

  const row = (id: string, pinned: boolean) => {
    const name = SERVICES[id].name;
    return (
      <View key={id} style={styles.row}>
        <Pressable onPress={() => openService(id)} accessibilityRole="button" accessibilityLabel={t('home.openOn', { service: name })}
          style={({ pressed }) => [styles.open, pressed && { opacity: 0.6 }]}>
          <PlatformBadge id={id} size={36} />
          <AppText variant="body" style={{ flex: 1 }} numberOfLines={1}>{name}</AppText>
        </Pressable>
        <Pressable onPress={() => quick.toggle(id)} disabled={!pinned && full} hitSlop={4}
          accessibilityRole="button" accessibilityState={{ selected: pinned, disabled: !pinned && full }}
          accessibilityLabel={t(pinned ? 'home.unpin' : 'home.pin', { service: name })}
          style={({ pressed }) => [styles.pin, pressed && { opacity: 0.6 }, !pinned && full && { opacity: 0.3 }]}>
          <Icon name={pinned ? 'pinFill' : 'pin'} size={20} color={pinned ? colors.tint : colors.textSecondary} />
        </Pressable>
      </View>
    );
  };
  const list = (ids: string[], pinned: boolean) => ids.map((id, i) => (
    <View key={id}>{i > 0 && <Separator />}{row(id, pinned)}</View>
  ));

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <AppText variant="title" accessibilityRole="header">{t('home.allPlatforms')}</AppText>
      <Section title={`${t('home.quickTitle')} · ${quick.ids.length}/${QUICK_MAX}`} footer={full ? t('home.quickFull') : t('home.quickHint')}>
        {quick.ids.length ? list(quick.ids, true) : <AppText variant="subhead" color={colors.textSecondary} style={styles.empty}>{t('home.quickEmpty')}</AppText>}
      </Section>
      <Section title={t('home.otherPlatforms')}>{list(others, false)}</Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  content: { padding: space.md, paddingTop: space.lg, paddingBottom: space.xxl, gap: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: space.md },
  open: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 56 },
  pin: { width: touch.min + space.xs, height: 56, alignItems: 'center', justifyContent: 'center' },
  empty: { padding: space.md },
});
