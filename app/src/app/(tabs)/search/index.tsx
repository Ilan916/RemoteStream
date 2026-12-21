// Recherche universelle : un film ou une série, où le regarder (selon le pays), puis l'ouvrir
// sur l'ordinateur depuis la fiche. Filtres Tout / Films / Séries / Mes plateformes,
// recherches récentes, et un état clair pour chaque cas (rien trouvé, hors ligne…).
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import Icon from '@/components/Icon';
import Screen from '@/components/Screen';
import { AppText, Button, EmptyState, ListRow, Section, Skeleton } from '@/components/ui';
import { keyOf, useCatalogSearch, useRecentSearches, useResultProviders, type CatalogError, type SearchResult } from '@/features/catalog/catalog';
import PlatformBadge from '@/features/catalog/PlatformBadge';
import { useCatalogPrefs } from '@/features/catalog/prefs';
import { badgeProviders, onMine, type Provider } from '@/features/catalog/providers';
import { SERVICES } from '@/features/catalog/services';
import { useI18n } from '@/i18n';
import { colors, radius, space, touch } from '@/theme/tokens';

type Filter = 'all' | 'movie' | 'tv' | 'mine';
const supported = (s: string | null) => !!s && !!SERVICES[s];

export default function Search() {
  const { t } = useI18n();
  const router = useRouter();
  const [input, setInput] = useState('');
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const prefs = useCatalogPrefs().data;
  const mine = prefs?.mine ?? [];
  const recent = useRecentSearches();

  // La recherche part une demi-seconde après la dernière frappe
  useEffect(() => {
    const timer = setTimeout(() => setQ(input.trim()), 450);
    return () => clearTimeout(timer);
  }, [input]);

  const type = filter === 'movie' || filter === 'tv' ? filter : null;
  const search = useCatalogSearch(q, type);
  const providers = useResultProviders(search.data, prefs?.region);
  const provOf = (r: SearchResult) => (providers.data ? providers.data[keyOf(r)] : undefined);
  const results = (search.data ?? []).filter((r) => filter !== 'mine' || onMine(provOf(r), mine) !== false);

  function open(r: SearchResult) {
    recent.add(q);
    router.push({ pathname: '/search/title/[type]/[id]', params: { type: r.type, id: String(r.id), title: r.title } });
  }

  const chips: [Filter, string][] = [['all', t('catalog.all')], ['movie', t('catalog.movies')], ['tv', t('catalog.shows')], ['mine', t('catalog.mine')]];
  const typing = input.trim() !== q;

  let body;
  if (input.trim().length === 0) {
    body = recent.recent.length ? (
      <Section title={t('catalog.recent')}>
        {recent.recent.map((r) => <ListRow key={r} icon="clock" iconColor={colors.textSecondary} title={r} onPress={() => setInput(r)} />)}
      </Section>
    ) : <EmptyState icon="search" title={t('catalog.introTitle')} text={t('catalog.introText')} />;
  } else if (input.trim().length < 2) {
    body = <EmptyState icon="search" title={t('catalog.minTitle')} text={t('catalog.minText')} />;
  } else if (filter === 'mine' && prefs && mine.length === 0) {
    body = <EmptyState icon="sliders" title={t('catalog.noPlatformsTitle')} text={t('catalog.noPlatformsText')}
      action={<Button title={t('catalog.choosePlatforms')} kind="secondary" onPress={() => router.navigate('/profile')} />} />;
  } else if (search.isError) {
    const code = (search.error as CatalogError).code ?? 'provider_down';
    body = <EmptyState icon={code === 'offline' ? 'wifiOff' : 'warning'} title={t(`catalog.errors.${code}.title`)} text={t(`catalog.errors.${code}.text`)}
      action={<Button title={t('common.retry')} kind="secondary" onPress={() => search.refetch()} />} />;
  } else if ((search.isPending || typing) && !search.data) {
    body = <View style={styles.skeletons}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} width="100%" height={84} radius={radius.md} />)}</View>;
  } else if (!results.length && !search.isFetching && !typing) {
    body = filter === 'mine' && search.data?.length
      ? <EmptyState icon="search" title={t('catalog.notMineTitle')} text={t('catalog.notMineText', { q })} />
      : <EmptyState icon="search" title={t('catalog.noResultTitle')} text={t('catalog.noResultText', { q })} />;
  } else {
    body = (
      <View style={[styles.list, (search.isFetching || typing) && { opacity: 0.6 }]}>
        {results.map((r) => <ResultRow key={keyOf(r)} r={r} providers={provOf(r)} mine={mine} onPress={() => open(r)} />)}
      </View>
    );
  }

  return (
    <Screen title={t('search.title')}>
      <View style={styles.field}>
        <Icon name="search" size={18} color={colors.textSecondary} />
        <TextInput
          value={input}
          onChangeText={setInput}
          onSubmitEditing={() => { setQ(input.trim()); if (input.trim().length >= 2) recent.add(input.trim()); }}
          placeholder={t('catalog.placeholder')}
          placeholderTextColor={colors.textTertiary}
          selectionColor={colors.tint}
          keyboardAppearance="dark"
          returnKeyType="search"
          autoCorrect={false}
          accessibilityLabel={t('search.title')}
          style={styles.input}
        />
        {!!input && (
          <Pressable onPress={() => setInput('')} hitSlop={11} accessibilityRole="button" accessibilityLabel={t('catalog.clear')} style={styles.clear}>
            <Icon name="close" size={14} color={colors.textSecondary} />
          </Pressable>
        )}
      </View>

      <View style={styles.chips} accessibilityRole="tablist">
        {chips.map(([f, label]) => (
          <Pressable key={f} onPress={() => setFilter(f)} accessibilityRole="tab" accessibilityState={{ selected: filter === f }}
            style={[styles.chip, filter === f && styles.chipOn]}>
            <AppText variant="footnote" color={filter === f ? colors.onBrand : colors.textSecondary} style={styles.bold}>{label}</AppText>
          </Pressable>
        ))}
      </View>

      {input.trim().length === 0 && recent.recent.length > 0 && (
        <Pressable onPress={recent.clear} hitSlop={8} accessibilityRole="button" style={styles.clearRecent}>
          <AppText variant="footnote" color={colors.tint}>{t('catalog.clearRecent')}</AppText>
        </Pressable>
      )}
      {body}
    </Screen>
  );
}

// Une ligne de résultat : affiche, titre, année et type, plateformes (squelette en attendant)
function ResultRow({ r, providers: list, mine, onPress }: { r: SearchResult; providers: Provider[] | null | undefined; mine: string[]; onPress: () => void }) {
  const { t, tn } = useI18n();
  const badges = list ? badgeProviders(list, mine, supported) : null;
  const meta = [r.year, r.type === 'tv' ? t('catalog.series') : t('catalog.movie')].filter(Boolean).join(' · ');
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${r.title}, ${meta}`}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface2 }]}>
      <View style={styles.poster}>
        {r.poster ? <Image source={{ uri: r.poster }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} accessibilityIgnoresInvertColors />
          : <Icon name="film" size={18} color={colors.textTertiary} />}
      </View>
      <View style={styles.main}>
        <AppText variant="body" numberOfLines={2} style={styles.bold}>{r.title || t('common.untitled')}</AppText>
        <AppText variant="footnote" color={colors.textSecondary}>{meta}</AppText>
        <View style={styles.badges}>
          {list === undefined ? (
            <><Skeleton width={22} height={22} radius={6} /><Skeleton width={22} height={22} radius={6} /></>
          ) : badges?.none ? (
            <AppText variant="caption" color={colors.textTertiary}>{t('catalog.nowhere')}</AppText>
          ) : badges ? (
            <>
              {badges.shown.map((s) => <PlatformBadge key={s} id={s} />)}
              {badges.more > 0 && (
                <AppText variant="caption" color={colors.textSecondary}>
                  {badges.shown.length ? `+${badges.more}` : tn('catalog.unsupportedCount', badges.more)}
                </AppText>
              )}
            </>
          ) : null}
        </View>
      </View>
      <Icon name="chevronRight" size={14} color={colors.textTertiary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 44, paddingHorizontal: space.sm,
    borderRadius: radius.sm, backgroundColor: colors.surface2, marginTop: space.sm,
  },
  input: { flex: 1, minHeight: 44, color: colors.text, fontSize: 17 },
  clear: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.surface3, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', gap: space.xs, marginTop: space.sm, flexWrap: 'wrap' },
  chip: { minHeight: 34, paddingHorizontal: space.sm, borderRadius: 17, backgroundColor: colors.surface, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.brand },
  clearRecent: { alignSelf: 'flex-end', minHeight: touch.min, justifyContent: 'center', marginBottom: -space.md },
  skeletons: { gap: space.xs, marginTop: space.md },
  list: { marginTop: space.md, gap: space.xxs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.xs, borderRadius: radius.md },
  poster: { width: 56, height: 84, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  main: { flex: 1, gap: 2 },
  badges: { flexDirection: 'row', alignItems: 'center', gap: space.xxs, marginTop: space.xxs, minHeight: 22 },
  bold: { fontWeight: '600' },
});
