// Affiche d'un contenu en cours (rangée « En cours ») : image, titre, épisode, avancement.
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import Icon from '@/components/Icon';
import { AppText, ProgressBar } from '@/components/ui';
import { serviceName } from '@/features/catalog/services';
import { episodeShort, mainTitle, progressOf, type Entry } from '@/features/library/format';
import { useI18n } from '@/i18n';
import { colors, radius, space } from '@/theme/tokens';

export const POSTER_WIDTH = 120;

export default function PosterCard({ entry, onPress }: { entry: Entry; onPress: () => void }) {
  const { t } = useI18n();
  const title = mainTitle(entry, t);
  const sub = episodeShort(entry, t) || serviceName(entry.platform);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t('home.resumeAria', { title: [title, sub].filter(Boolean).join(' ') })}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.8 }]}>
      <View style={styles.art}>
        {entry.poster ? <Image source={{ uri: entry.poster }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} accessibilityIgnoresInvertColors />
          : <Icon name="film" size={28} color={colors.textTertiary} />}
      </View>
      <ProgressBar value={progressOf(entry)} height={3} />
      <AppText variant="footnote" numberOfLines={1} style={styles.bold}>{title}</AppText>
      {!!sub && <AppText variant="caption" color={colors.textSecondary} numberOfLines={1}>{sub}</AppText>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { width: POSTER_WIDTH, gap: space.xxs },
  art: { width: POSTER_WIDTH, aspectRatio: 2 / 3, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  bold: { fontWeight: '600' },
});
