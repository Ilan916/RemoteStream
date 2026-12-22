// Une case de la grille de la bibliothèque : affiche, titre, et pour les titres vus la note et le
// coup de cœur. Mémorisée : la grille peut compter des centaines de titres.
import { Image } from 'expo-image';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import Icon from '@/components/Icon';
import { AppText } from '@/components/ui';
import { StarsDisplay } from '@/features/library/components/Stars';
import { starsText } from '@/features/library/rating';
import type { LibraryTitle } from '@/features/library/titles';
import { useI18n } from '@/i18n';
import { colors, radius, space } from '@/theme/tokens';

function LibraryTile({ item, width, onPress }: { item: LibraryTitle; width: number; onPress: (item: LibraryTitle) => void }) {
  const { t, locale } = useI18n();
  const title = item.title || t('common.untitled');
  const label = [
    title,
    item.rating != null ? t('library.ratingAria', { stars: starsText(item.rating, locale) }) : '',
    item.liked ? t('library.liked') : '',
  ].filter(Boolean).join(', ');
  return (
    <Pressable onPress={() => onPress(item)} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [{ width }, styles.tile, pressed && { opacity: 0.75 }]}>
      <View style={styles.art}>
        {item.poster ? <Image source={{ uri: item.poster }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150}
          recyclingKey={`${item.tmdb_type}:${item.tmdb_id}`} accessibilityIgnoresInvertColors />
          : <AppText variant="caption" color={colors.textSecondary} center numberOfLines={4} style={styles.fallback}>{title}</AppText>}
      </View>
      <AppText variant="caption" numberOfLines={1} style={styles.title}>{title}</AppText>
      {(item.rating != null || item.liked) && (
        <View style={styles.meta}>
          <StarsDisplay rating={item.rating} />
          {item.liked && <Icon name="heartFill" size={10} color={colors.danger} />}
        </View>
      )}
    </Pressable>
  );
}

export default memo(LibraryTile);

const styles = StyleSheet.create({
  tile: { gap: 3 },
  art: { aspectRatio: 2 / 3, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  fallback: { padding: space.xs },
  title: { fontWeight: '600', marginTop: 2 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: space.xxs, minHeight: 12 },
});
