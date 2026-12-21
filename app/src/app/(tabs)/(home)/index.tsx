// Accueil : « Reprendre » (le dernier contenu, en grand), « En cours » (les autres, en affiches),
// et « Mes plateformes » à ouvrir sur l'ordinateur. Historique complet depuis l'en-tête.
import { useRouter } from 'expo-router';
import { FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import Icon from '@/components/Icon';
import Screen from '@/components/Screen';
import { AppText, Button, EmptyState, Skeleton } from '@/components/ui';
import PlatformTile from '@/features/catalog/PlatformTile';
import { useCatalogPrefs } from '@/features/catalog/prefs';
import HeroCard from '@/features/library/components/HeroCard';
import PosterCard, { POSTER_WIDTH } from '@/features/library/components/PosterCard';
import { useLibrary } from '@/features/library/library';
import { useOpenOnComputer } from '@/features/remote/open';
import { useI18n } from '@/i18n';
import { colors, radius, space, touch } from '@/theme/tokens';

export default function Home() {
  const { t } = useI18n();
  const router = useRouter();
  const library = useLibrary();
  const prefs = useCatalogPrefs();
  const { resume, openService } = useOpenOnComputer();
  const [first, ...others] = library.data?.resume ?? [];

  const historyButton = (
    <Pressable onPress={() => router.push('/history')} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('home.historyOpen')} style={styles.headerBtn}>
      <Icon name="history" size={22} color={colors.tint} />
    </Pressable>
  );

  return (
    <Screen title={t('home.title')} right={historyButton} refreshing={library.isRefetching} onRefresh={() => { library.refetch(); prefs.refetch(); }}>
      {library.isPending ? (
        <View style={styles.block}>
          <Skeleton width="100%" height={300} radius={radius.lg} />
          <View style={styles.row}>{[0, 1, 2].map((i) => <Skeleton key={i} width={POSTER_WIDTH} height={180} />)}</View>
        </View>
      ) : library.isError && !library.data ? (
        <EmptyState icon="wifiOff" title={t('home.errorTitle')} text={t('home.errorText')}
          action={<Button title={t('common.retry')} kind="secondary" onPress={() => library.refetch()} />} />
      ) : first ? (
        <View style={styles.block}>
          {library.isError && <AppText variant="footnote" color={colors.textSecondary}>{t('home.offlineCached')}</AppText>}
          <AppText variant="headline" accessibilityRole="header">{t('home.resume')}</AppText>
          <HeroCard entry={first} onPress={() => resume(first)} />
        </View>
      ) : (
        <EmptyState icon="clock" title={t('home.emptyTitle')} text={t('home.emptyText')} />
      )}

      {others.length > 0 && (
        <View style={styles.block}>
          <AppText variant="headline" accessibilityRole="header">{t('home.inProgress')}</AppText>
          <FlatList
            horizontal
            data={others}
            keyExtractor={(e) => e.contentId}
            renderItem={({ item }) => <PosterCard entry={item} onPress={() => resume(item)} />}
            ItemSeparatorComponent={() => <View style={{ width: space.sm }} />}
            showsHorizontalScrollIndicator={false}
            style={styles.bleed}
            contentContainerStyle={styles.bleedContent}
          />
        </View>
      )}

      <View style={styles.block}>
        <AppText variant="headline" accessibilityRole="header">{t('home.myPlatforms')}</AppText>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.bleedContent}>
          {(prefs.data?.shown ?? []).map((id) => <PlatformTile key={id} id={id} onPress={() => openService(id)} />)}
          <PlatformTile all onPress={() => router.push('/platforms')} />
        </ScrollView>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerBtn: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
  block: { gap: space.sm, marginTop: space.lg },
  row: { flexDirection: 'row', gap: space.sm },
  // Les rangées horizontales vont jusqu'aux bords de l'écran
  bleed: { marginHorizontal: -space.md },
  bleedContent: { paddingHorizontal: space.md },
});
