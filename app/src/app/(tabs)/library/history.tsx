// Historique complet : par pages, toucher une ligne relance le contenu, la croix le retire ;
// « Tout effacer » avec confirmation (définitif, sur tous les appareils).
import { Image } from 'expo-image';
import { useNavigation, useRouter } from 'expo-router';
import { useLayoutEffect } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';

import Icon from '@/components/Icon';
import { AppText, Button, EmptyState, ProgressBar, Skeleton } from '@/components/ui';
import { serviceName } from '@/features/catalog/services';
import { episodeShort, mainTitle, progressOf, type Entry } from '@/features/library/format';
import { useHistory, useLibrary, useLibraryActions } from '@/features/library/library';
import { useOpenOnComputer } from '@/features/remote/open';
import { useI18n } from '@/i18n';
import { ago } from '@/lib/time';
import { colors, radius, space, touch, type } from '@/theme/tokens';

export default function History() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const navigation = useNavigation();
  const history = useHistory();
  const since = useLibrary().data?.trackingSince;
  const { remove, clear } = useLibraryActions();
  const { resume } = useOpenOnComputer();
  const entries = history.data?.pages.flatMap((p) => p.entries) ?? [];

  function confirmClear() {
    Alert.alert(t('home.clearTitle'), t('home.clearConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('home.clear'), style: 'destructive', onPress: () => clear.mutate() },
    ]);
  }

  // Titre et « Tout effacer » dans la barre de navigation native
  useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: true, title: t('home.history'), headerTransparent: false, headerLargeTitle: true,
      headerStyle: { backgroundColor: colors.background }, headerLargeTitleStyle: { color: colors.text }, headerTitleStyle: { color: colors.text },
      headerRight: () => entries.length > 0 && (
        <Pressable onPress={confirmClear} hitSlop={8} accessibilityRole="button">
          <AppText variant="body" color={colors.danger}>{t('home.clear')}</AppText>
        </Pressable>
      ),
    });
  });

  const row = ({ item: e }: { item: Entry }) => {
    const title = mainTitle(e, t);
    const sub = [episodeShort(e, t), serviceName(e.platform), ago(new Date(e.lastWatchedAt).toISOString(), locale, t), e.status === 'completed' && t('home.completed')]
      .filter(Boolean).join(' · ');
    return (
      <View style={styles.row}>
        <Pressable onPress={() => resume(e)} accessibilityRole="button" accessibilityLabel={`${t('home.resumeAria', { title })}, ${sub}`}
          style={({ pressed }) => [styles.main, pressed && { opacity: 0.7 }]}>
          <View style={styles.thumb}>
            {e.poster ? <Image source={{ uri: e.poster }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
              : <Icon name="film" size={18} color={colors.textTertiary} />}
          </View>
          <View style={styles.text}>
            <AppText variant="body" numberOfLines={1}>{title}</AppText>
            <AppText variant="footnote" color={colors.textSecondary} numberOfLines={1}>{sub}</AppText>
            {e.status !== 'completed' && <ProgressBar value={progressOf(e)} height={3} style={styles.bar} />}
            {/* Titre non reconnu : on le choisit soi-même, il entre alors dans la bibliothèque */}
            {e.tmdb?.unmatched && (
              <Pressable onPress={() => router.push({ pathname: '/relink', params: { contentId: e.contentId, q: title } })}
                accessibilityRole="button" accessibilityHint={t('library.relink.text')} style={styles.find}>
                <AppText variant="footnote" color={colors.tint}>{t('library.relink.find')}</AppText>
              </Pressable>
            )}
          </View>
        </Pressable>
        <Pressable onPress={() => remove.mutate(e.contentId)} hitSlop={4} accessibilityRole="button"
          accessibilityLabel={t('home.deleteOf', { title })} style={styles.del}>
          <Icon name="close" size={16} color={colors.textTertiary} />
        </Pressable>
      </View>
    );
  };

  if (history.isPending) {
    return <View style={styles.root}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} width="100%" height={72} radius={radius.md} style={styles.skeleton} />)}</View>;
  }
  if (history.isError) {
    return <View style={styles.root}><EmptyState icon="wifiOff" title={t('home.errorTitle')} text={t('home.errorText')}
      action={<Button title={t('common.retry')} kind="secondary" onPress={() => history.refetch()} />} /></View>;
  }
  return (
    <FlatList
      style={styles.list}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.content}
      data={entries}
      keyExtractor={(e) => e.contentId}
      renderItem={row}
      ItemSeparatorComponent={() => <View style={styles.sep} />}
      onEndReached={() => history.hasNextPage && !history.isFetchingNextPage && history.fetchNextPage()}
      onEndReachedThreshold={0.5}
      ListEmptyComponent={<EmptyState icon="clock" title={t('home.historyEmpty')} text={t('home.emptyText')} />}
      ListFooterComponent={
        history.isFetchingNextPage ? <ActivityIndicator color={colors.tint} style={styles.footer} />
          : since && entries.length > 0 ? (
            <AppText variant="footnote" color={colors.textTertiary} center style={styles.footer}>
              {t('home.since', { date: new Date(since).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }) })}
            </AppText>
          ) : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: colors.background },
  root: { flex: 1, backgroundColor: colors.background, padding: space.md, gap: space.xs },
  content: { padding: space.md, paddingBottom: 160 },
  skeleton: { marginBottom: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 72 },
  thumb: { width: 44, height: 66, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  bar: { marginTop: space.xxs },
  find: { alignSelf: 'flex-start', minHeight: touch.min, justifyContent: 'center' },
  del: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: 44 + space.sm },
  footer: { paddingVertical: space.lg, fontSize: type.footnote.fontSize },
});
