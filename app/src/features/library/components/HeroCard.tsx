// Carte « Reprendre » : le dernier contenu regardé, en grand, avec son avancement.
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import Icon from '@/components/Icon';
import { AppText, ProgressBar } from '@/components/ui';
import { serviceName } from '@/features/catalog/services';
import { episodeLong, mainTitle, progressOf, remaining, type Entry } from '@/features/library/format';
import { getLanguage, useI18n } from '@/i18n';
import { ago } from '@/lib/time';
import { colors, radius, space } from '@/theme/tokens';

export default function HeroCard({ entry, onPress }: { entry: Entry; onPress: () => void }) {
  const { t } = useI18n();
  const title = mainTitle(entry, t);
  const sub = episodeLong(entry, t);
  const foot = remaining(entry, t) ?? ago(new Date(entry.lastWatchedAt).toISOString(), getLanguage().locale, t);
  const image = entry.backdrop || entry.poster;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t('home.resumeAria', { title: [title, sub].filter(Boolean).join(', ') })}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] }]}>
      <View style={styles.art}>
        {image ? (
          <Image source={{ uri: image }} style={StyleSheet.absoluteFill} contentFit={entry.backdrop ? 'cover' : 'contain'} transition={200} accessibilityIgnoresInvertColors />
        ) : (
          <Icon name="film" size={44} color={colors.textTertiary} />
        )}
        <View style={styles.chip}><AppText variant="caption" style={styles.bold}>{serviceName(entry.platform)}</AppText></View>
      </View>
      <View style={styles.body}>
        <AppText variant="title" numberOfLines={2}>{title}</AppText>
        {!!sub && <AppText variant="subhead" color={colors.textSecondary} numberOfLines={1}>{sub}</AppText>}
        <ProgressBar value={progressOf(entry)} style={styles.bar} />
        <View style={styles.foot}>
          <AppText variant="footnote" color={colors.textSecondary} style={{ flex: 1 }}>{foot}</AppText>
          <View style={styles.play}><Icon name="play" size={18} color={colors.onBrand} /></View>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.surface },
  art: { aspectRatio: 16 / 9, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  chip: { position: 'absolute', top: space.sm, left: space.sm, backgroundColor: 'rgba(11, 10, 18, 0.75)', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  body: { padding: space.md, gap: space.xxs },
  bar: { marginTop: space.xs },
  foot: { flexDirection: 'row', alignItems: 'center', marginTop: space.xs },
  play: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  bold: { fontWeight: '600' },
});
