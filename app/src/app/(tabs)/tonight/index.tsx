// « Ce soir » : trouver quoi regarder en balayant des cartes (mes plateformes, rien de déjà vu),
// puis le lancer sur l'ordinateur d'un geste. Filtres légers en haut, boutons équivalents aux
// gestes sous la carte, « Retour » annule le dernier choix.
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Icon, { type IconName } from '@/components/Icon';
import Segmented from '@/components/Segmented';
import { AppText, Button, EmptyState } from '@/components/ui';
import { useSession } from '@/features/auth/session';
import { fetchTitle, titleKey, useTitle } from '@/features/catalog/catalog';
import { useCatalogPrefs } from '@/features/catalog/prefs';
import { SERVICES } from '@/features/catalog/services';
import { cardKey, recordSwipe, track, undoSwipe, useDeck, type Card, type Filters } from '@/features/discover/deck';
import LaunchSheet from '@/features/discover/LaunchSheet';
import SwipeCard from '@/features/discover/SwipeCard';
import { launchProvider, type Decision } from '@/features/discover/weights';
import { writeTitle } from '@/features/library/titles';
import { GENRES } from '@/features/profile/profile';
import { useOpenOnComputer } from '@/features/remote/open';
import { getLanguage, useI18n } from '@/i18n';
import { colors, radius, space, touch } from '@/theme/tokens';

const supported = (s: string | null) => !!s && !!SERVICES[s];
type Done = { card: Card; decision: Decision; later?: boolean };

export default function Tonight() {
  const { t } = useI18n();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const client = useQueryClient();
  const uid = useSession().session?.user.id;
  const prefs = useCatalogPrefs().data;
  const { watchTitle } = useOpenOnComputer();
  const [openedAt] = useState(() => Date.now());

  const [filters, setFilters] = useState<Filters>({ type: 'movie', short: false, genre: null });
  const deck = useDeck(filters);
  const [history, setHistory] = useState<Done[]>([]);
  const [asking, setAsking] = useState<Card | null>(null);

  const doneKeys = new Set(history.map((h) => cardKey(h.card)));
  const cards = (deck.data?.pages ?? []).flatMap((p) => p.results).filter((c, i, all) =>
    !doneKeys.has(cardKey(c)) && all.findIndex((o) => cardKey(o) === cardKey(c)) === i);
  const top = cards[0];
  const region = prefs?.region;
  const mine = prefs?.mine ?? [];
  const topDetails = useTitle(top?.type ?? 'movie', top?.id ?? NaN, region).data;
  const askDetails = useTitle(asking?.type ?? 'movie', asking?.id ?? NaN, region);
  const topService = launchProvider(topDetails?.providers, mine, supported)?.service ?? null;
  const askProvider = launchProvider(askDetails.data?.providers, mine, supported);

  // Fiches des deux cartes suivantes chargées d'avance (casting, plateformes) ; paquet complété à temps
  const nextKeys = cards.slice(1, 3).map(cardKey).join(',');
  useEffect(() => {
    if (!region) return;
    const lang = getLanguage().locale;
    for (const k of nextKeys ? nextKeys.split(',') : []) {
      const [type, id] = k.split(':') as ['movie' | 'tv', string];
      client.prefetchQuery({ queryKey: titleKey(type, Number(id), region, lang), queryFn: () => fetchTitle(type, Number(id), region, lang), staleTime: 60 * 60_000 });
    }
  }, [nextKeys, region, client]);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = deck;
  useEffect(() => {
    if (cards.length < 5 && hasNextPage && !isFetchingNextPage) fetchNextPage();
  }, [cards.length, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const refreshLibrary = () => client.invalidateQueries({ queryKey: ['libraryTitles', uid] });
  const failed = () => Alert.alert(t('tonight.saveError'));
  const card = (c: Card) => ({ title: c.title, year: c.year || null, poster: c.poster, backdrop: c.backdrop });

  const onSwipe = (c: Card, d: Decision) => {
    if (!uid) return;
    setHistory((h) => [...h.slice(-29), { card: c, decision: d }]);
    track('tonight_swipe', { decision: d, type: c.type });
    recordSwipe(uid, c, d).catch(failed);
    if (d === 'like') setAsking(c);
    if (d === 'seen') writeTitle(uid, c.type, c.id, { status: 'watched', ...card(c) }, true).then(refreshLibrary, failed);
  };
  const swipeTop = (d: Decision) => top && onSwipe(top, d);

  const later = () => {
    if (!asking || !uid) return;
    const c = asking;
    setAsking(null);
    setHistory((h) => h.map((x) => (cardKey(x.card) === cardKey(c) ? { ...x, later: true } : x)));
    track('tonight_later', { type: c.type });
    writeTitle(uid, c.type, c.id, { status: 'watchlist', ...card(c) }, true).then(refreshLibrary, failed);
  };
  const launch = () => {
    if (!asking || !askProvider?.service) return;
    const c = asking;
    setAsking(null);
    track('tonight_launch', { service: askProvider.service, type: c.type, ms: Date.now() - openedAt, swipes: history.length });
    watchTitle(askProvider.service, c, askProvider.kind);
  };
  const undo = () => {
    const last = history.at(-1);
    if (!last || !uid) return;
    setHistory((h) => h.slice(0, -1));
    track('tonight_undo', { decision: last.decision });
    undoSwipe(last.card).catch(failed);
    if (last.decision === 'seen' || last.later) {
      writeTitle(uid, last.card.type, last.card.id, { deleted_at: new Date().toISOString() }).then(refreshLibrary, failed);
    }
  };

  const setFilter = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));
  const noPlatforms = prefs && mine.length === 0;

  return (
    <View style={[styles.root, { paddingTop: insets.top + space.xs }]}>
      <AppText variant="largeTitle" accessibilityRole="header" style={styles.title}>{t('tonight.title')}</AppText>
      <Segmented values={[t('tonight.movies'), t('tonight.series')]} index={filters.type === 'movie' ? 0 : 1}
        onChange={(i) => setFilter({ type: i === 0 ? 'movie' : 'tv' })} label={t('tonight.title')} style={styles.segmented} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll} contentContainerStyle={styles.chips}
        accessibilityLabel={t('tonight.genres')}>
        {filters.type === 'movie' && (
          <Chip label={t('tonight.short')} on={filters.short} onPress={() => setFilter({ short: !filters.short })} />
        )}
        <Chip label={t('tonight.forYou')} on={filters.genre === null} onPress={() => setFilter({ genre: null })} />
        {GENRES.map((g) => (
          <Chip key={g} label={t(`profile.genreNames.${g}`)} on={filters.genre === g} onPress={() => setFilter({ genre: filters.genre === g ? null : g })} />
        ))}
      </ScrollView>

      <View style={styles.deck}>
        {noPlatforms ? (
          <EmptyState icon="grid" title={t('tonight.noPlatformsTitle')} text={t('tonight.noPlatformsText')}
            action={<Button title={t('tonight.choosePlatforms')} onPress={() => router.push('/platforms')} />} />
        ) : deck.isError && !cards.length ? (
          <EmptyState icon="wifiOff" title={t('tonight.error')}
            action={<Button kind="secondary" title={t('common.retry')} onPress={() => deck.refetch()} />} />
        ) : top ? (
          <>
            {cards[1] && <View style={[styles.behind]} pointerEvents="none" />}
            <SwipeCard key={cardKey(top)} card={top} details={topDetails} service={topService} onSwipe={swipeTop} />
          </>
        ) : deck.isPending || isFetchingNextPage ? (
          <ActivityIndicator color={colors.tint} size="large" />
        ) : (
          <EmptyState icon="film" title={t('tonight.emptyTitle')} text={t('tonight.emptyText')}
            action={filters.genre || filters.short
              ? <Button kind="secondary" title={t('tonight.allGenres')} onPress={() => setFilter({ genre: null, short: false })} />
              : undefined} />
        )}
      </View>

      <View style={[styles.actions, { marginBottom: insets.bottom + 96 }]}>
        <Round icon="back" label={t('tonight.undo')} size={touch.min} onPress={undo} disabled={!history.length} />
        <Round icon="close" label={t('tonight.pass')} size={64} color={colors.danger} onPress={() => swipeTop('pass')} disabled={!top} />
        <Round icon="eye" label={t('tonight.seen')} size={52} color={colors.brandLight} onPress={() => swipeTop('seen')} disabled={!top} />
        <Round icon="heartFill" label={t('tonight.like')} size={64} color={colors.success} onPress={() => swipeTop('like')} disabled={!top} />
      </View>

      <LaunchSheet card={asking} service={askProvider?.service ?? null} loading={askDetails.isPending && !!asking}
        onLaunch={launch} onLater={later} onCancel={() => setAsking(null)} />
    </View>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && { opacity: 0.7 }]}>
      <AppText variant="subhead" color={on ? colors.brandLight : colors.textSecondary}>{label}</AppText>
    </Pressable>
  );
}

function Round({ icon, label, size, color = colors.textSecondary, onPress, disabled }: {
  icon: IconName; label: string; size: number; color?: string; onPress: () => void; disabled?: boolean;
}) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }} hitSlop={6}
      style={({ pressed }) => [styles.round, { width: size, height: size, borderRadius: size / 2 }, pressed && { opacity: 0.7 }, disabled && { opacity: 0.35 }]}>
      <Icon name={icon} size={size * 0.42} color={color} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  title: { paddingHorizontal: space.md, marginBottom: space.xs },
  segmented: { marginHorizontal: space.md },
  chipsScroll: { flexGrow: 0, marginTop: space.sm },
  chips: { gap: space.xs, paddingHorizontal: space.md },
  chip: {
    minHeight: 36, justifyContent: 'center', paddingHorizontal: space.sm, borderRadius: radius.pill,
    backgroundColor: colors.surface2, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line,
  },
  chipOn: { backgroundColor: colors.brandSoft, borderColor: colors.tint },
  deck: { flex: 1, margin: space.md, alignItems: 'center', justifyContent: 'center' },
  behind: {
    ...StyleSheet.absoluteFill, top: space.xs, left: space.sm, right: space.sm, bottom: -space.xs,
    borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line,
  },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.lg },
  round: {
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface2,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line,
  },
});
