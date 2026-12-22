// Bibliothèque : Vus · En cours · À voir en grille d'affiches (3 colonnes), la plus récente
// d'abord. La liste choisie est gardée dans l'adresse (?list=…). Historique en haut à droite.
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { FlatList, Platform, Pressable, RefreshControl, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Icon from '@/components/Icon';
import Segmented from '@/components/Segmented';
import { AppText, Button, EmptyState, Skeleton } from '@/components/ui';
import LibraryTile from '@/features/library/components/LibraryTile';
import { LISTS, useLibraryList, type LibraryTitle, type ListStatus } from '@/features/library/titles';
import { useI18n } from '@/i18n';
import { usePullRefresh } from '@/lib/pull-refresh';
import { colors, radius, space, touch } from '@/theme/tokens';

const COLS = 3;
const GAP = space.sm;
const PAD = space.md;

export default function Library() {
  const { t } = useI18n();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams<{ list?: string }>();
  const list: ListStatus = LISTS.includes(params.list as ListStatus) ? (params.list as ListStatus) : 'watched';
  const q = useLibraryList(list);
  // Retour sur l'onglet : la liste est rechargée si elle date (le suivi a pu la changer entre-temps)
  const { isStale, refetch } = q;
  useFocusEffect(useCallback(() => { if (isStale) refetch(); }, [isStale, refetch]));
  const pull = usePullRefresh(refetch);
  const tileWidth = Math.floor((width - PAD * 2 - GAP * (COLS - 1)) / COLS);

  const open = useCallback((item: LibraryTitle) => router.push({
    pathname: '/library/title/[type]/[id]', params: { type: item.tmdb_type, id: String(item.tmdb_id), title: item.title ?? '' },
  }), [router]);

  const header = (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <AppText variant="largeTitle" accessibilityRole="header" style={styles.flex}>{t('library.title')}</AppText>
        <Pressable onPress={() => router.push('/library/history')} hitSlop={8} accessibilityRole="button"
          accessibilityLabel={t('home.historyOpen')} style={styles.headerBtn}>
          <Icon name="history" size={22} color={colors.tint} />
        </Pressable>
      </View>
      <Segmented values={LISTS.map((s) => t(`library.lists.${s}`))} index={LISTS.indexOf(list)}
        onChange={(i) => router.setParams({ list: LISTS[i] })} label={t('library.list')} />
    </View>
  );

  let empty;
  if (q.isPending) {
    empty = <View style={styles.grid}>{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} width={tileWidth} height={tileWidth * 1.5} radius={radius.sm} />)}</View>;
  } else if (q.isError) {
    empty = <EmptyState icon="wifiOff" title={t('home.errorTitle')} text={t('home.errorText')}
      action={<Button title={t('common.retry')} kind="secondary" onPress={() => q.refetch()} />} />;
  } else {
    empty = <EmptyState icon={list === 'watchlist' ? 'bookmark' : list === 'watching' ? 'play' : 'film'}
      title={t(`library.empty.${list}.title`)} text={t(`library.empty.${list}.text`)}
      action={list !== 'watching' ? <Button title={t('library.findTitle')} kind="secondary" icon="search" onPress={() => router.navigate('/search')} /> : undefined} />;
  }

  return (
    <View style={styles.root}>
      <FlatList
        data={q.data ?? []}
        keyExtractor={(item) => `${item.tmdb_type}:${item.tmdb_id}`}
        renderItem={({ item }) => <LibraryTile item={item} width={tileWidth} onPress={open} />}
        numColumns={COLS}
        columnWrapperStyle={styles.row}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, { paddingTop: (Platform.OS === 'ios' ? 0 : insets.top) + space.xs, paddingBottom: insets.bottom + 140 }]}
        refreshControl={<RefreshControl {...pull} tintColor={colors.tint} />}
        initialNumToRender={12}
        windowSize={7}
      />
      <View pointerEvents="none" style={[styles.statusBand, { height: insets.top }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  statusBand: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: colors.background },
  content: { paddingHorizontal: PAD, gap: space.md },
  header: { gap: space.sm, marginBottom: space.xs },
  titleRow: { flexDirection: 'row', alignItems: 'center', marginTop: space.sm },
  flex: { flex: 1 },
  headerBtn: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
  row: { gap: GAP },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
});
