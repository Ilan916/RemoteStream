// Fiche d'un titre, commune aux onglets Recherche et Bibliothèque : image, « Ma bibliothèque »
// (note, liste, avis), résumé, genres, réalisation ou création, casting, et « Regarder sur »
// groupé par offre (mes plateformes d'abord). Toucher une plateforme prise en charge ouvre le
// titre sur l'ordinateur ; la télécommande suit l'ouverture.
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Icon from '@/components/Icon';
import { AppText, Button, EmptyState, Skeleton } from '@/components/ui';
import { useTitle, type CatalogError, type MediaType, type Person, type Title } from '@/features/catalog/catalog';
import PlatformBadge from '@/features/catalog/PlatformBadge';
import { useCatalogPrefs } from '@/features/catalog/prefs';
import LibraryPanel from '@/features/library/components/LibraryPanel';
import { groupByKind, type Provider } from '@/features/catalog/providers';
import { SERVICES } from '@/features/catalog/services';
import { useOpenOnComputer } from '@/features/remote/open';
import { tn, useI18n } from '@/i18n';
import { colors, radius, space } from '@/theme/tokens';

const supported = (s: string | null) => !!s && !!SERVICES[s];

// L'image monte jusqu'en haut de l'écran, sous la flèche de retour (voile sombre pour la lisibilité)
export default function TitleScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ type: MediaType; id: string; title?: string }>();
  const prefs = useCatalogPrefs().data;
  const sheet = useTitle(params.type, Number(params.id), prefs?.region);
  const d = sheet.data;

  if (sheet.isError) {
    const code = (sheet.error as CatalogError).code ?? 'provider_down';
    return (
      <View style={[styles.root, styles.center]}>
        <EmptyState icon={code === 'offline' ? 'wifiOff' : 'warning'} title={t(`catalog.errors.${code}.title`)} text={t(`catalog.errors.${code}.text`)}
          action={<Button title={t('common.retry')} kind="secondary" onPress={() => sheet.refetch()} />} />
      </View>
    );
  }

  return (
    <View style={styles.root}>
    <ScrollView style={styles.root} contentInsetAdjustmentBehavior="never" contentContainerStyle={{ paddingBottom: insets.bottom + 160 }}>
      <View style={styles.backdrop}>
        {d?.backdrop ? <Image source={{ uri: d.backdrop }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} accessibilityIgnoresInvertColors /> : null}
        <View style={styles.shade} />
      </View>
      <View style={styles.head}>
        <View style={styles.poster}>
          {d?.poster ? <Image source={{ uri: d.poster }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
            : <Icon name="film" size={28} color={colors.textTertiary} />}
        </View>
        <View style={styles.headText}>
          <AppText variant="title" accessibilityRole="header">{d?.title ?? params.title ?? ''}</AppText>
          {d ? <AppText variant="footnote" color={colors.textSecondary}>{metaLine(d, t)}</AppText> : <Skeleton width={160} height={14} />}
        </View>
      </View>

      <View style={styles.body}>
        <LibraryPanel type={params.type} id={Number(params.id)}
          info={d ? { title: d.title, year: d.year || null, poster: d.poster, backdrop: d.backdrop, seasons: d.seasons } : null} />
        {!d ? (
          <View style={styles.gap}>{[0, 1, 2].map((i) => <Skeleton key={i} width="100%" height={16} />)}<Skeleton width="100%" height={180} radius={radius.md} /></View>
        ) : (
          <>
            {d.genres.length > 0 && <AppText variant="footnote" color={colors.textTertiary}>{d.genres.join(' · ')}</AppText>}
            {!!d.overview && <Overview text={d.overview} />}
            {d.directors.length > 0 && (
              <AppText variant="subhead" color={colors.textSecondary}>
                {t(d.type === 'tv' ? 'catalog.createdBy' : 'catalog.directedBy', { names: d.directors.join(', ') })}
              </AppText>
            )}
            <WatchOn title={d} mine={prefs?.mine ?? []} />
            {d.cast.length > 0 && <Cast people={d.cast} />}
          </>
        )}
      </View>
    </ScrollView>
    <View pointerEvents="none" style={[styles.statusBand, { height: insets.top }]} />
    </View>
  );
}

function metaLine(d: Title, t: (k: string, p?: Record<string, string | number>) => string) {
  const runtime = d.runtime
    ? d.runtime >= 60 ? t('catalog.runtimeHours', { h: Math.floor(d.runtime / 60), m: d.runtime % 60 ? String(d.runtime % 60).padStart(2, '0') : '' }).trim() : t('catalog.runtimeMinutes', { m: d.runtime })
    : '';
  const seasons = d.seasons ? tn('catalog.seasons', d.seasons) : '';
  return [d.year, d.type === 'tv' ? t('catalog.series') : t('catalog.movie'), seasons || runtime].filter(Boolean).join(' · ');
}

// Résumé replié sur 4 lignes
function Overview({ text }: { text: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityHint={open ? t('catalog.less') : t('catalog.more')}>
      <AppText variant="body" numberOfLines={open ? undefined : 4}>{text}</AppText>
      <AppText variant="subhead" color={colors.tint} style={styles.more}>{open ? t('catalog.less') : t('catalog.more')}</AppText>
    </Pressable>
  );
}

function WatchOn({ title, mine }: { title: Title; mine: string[] }) {
  const { t } = useI18n();
  const { watchTitle } = useOpenOnComputer();
  const groups = groupByKind(title.providers ?? [], mine, supported);
  return (
    <View style={styles.gap}>
      <AppText variant="headline" accessibilityRole="header">{t('catalog.watchOn')}</AppText>
      {!groups.length ? (
        <AppText variant="subhead" color={colors.textSecondary}>{t('catalog.nowhere')}</AppText>
      ) : groups.map((g) => (
        <View key={g.kind} style={styles.group}>
          <AppText variant="footnote" color={colors.textSecondary} style={styles.caps}>{t(`offers.${g.kind}.short`).toUpperCase()}</AppText>
          <View style={styles.card}>
            {g.items.map((p, i) => <ProviderRow key={`${p.service ?? p.name}-${i}`} p={p} mine={mine} sub={t(`offers.${g.kind}.long`)}
              onPress={() => p.service && watchTitle(p.service, title, p.kind)} />)}
          </View>
        </View>
      ))}
    </View>
  );
}

function ProviderRow({ p, mine, sub, onPress }: { p: Provider; mine: string[]; sub: string; onPress: () => void }) {
  const { t } = useI18n();
  const ok = supported(p.service);
  const name = ok ? SERVICES[p.service!].name : p.name || t('catalog.platform');
  const content = (
    <>
      {ok ? <PlatformBadge id={p.service!} size={32} /> : (
        <View style={styles.logo}>
          {p.logo ? <Image source={{ uri: p.logo }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
            : <AppText variant="caption">{name.slice(0, 2)}</AppText>}
        </View>
      )}
      <View style={styles.provText}>
        <View style={styles.nameRow}>
          <AppText variant="body" numberOfLines={1} style={!ok && { color: colors.textSecondary }}>{name}</AppText>
          {!!p.service && mine.includes(p.service) && (
            <View style={styles.tag}><AppText variant="caption" color={colors.brandLight} style={styles.bold}>{t('catalog.selected')}</AppText></View>
          )}
        </View>
        <AppText variant="footnote" color={colors.textSecondary}>{ok ? sub : t('catalog.unsupported')}</AppText>
      </View>
      {ok && <View style={styles.go}><Icon name="play" size={14} color={colors.onBrand} /></View>}
    </>
  );
  if (!ok) return <View style={[styles.prow, { opacity: 0.7 }]}>{content}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={t('catalog.watchOnService', { service: name })}
      style={({ pressed }) => [styles.prow, pressed && { backgroundColor: colors.surface3 }]}>
      {content}
    </Pressable>
  );
}

function Cast({ people }: { people: Person[] }) {
  const { t } = useI18n();
  return (
    <View style={styles.gap}>
      <AppText variant="headline" accessibilityRole="header">{t('catalog.cast')}</AppText>
      <FlatList
        horizontal
        data={people}
        keyExtractor={(p, i) => `${p.name}-${i}`}
        showsHorizontalScrollIndicator={false}
        style={styles.bleed}
        contentContainerStyle={styles.bleedContent}
        ItemSeparatorComponent={() => <View style={{ width: space.sm }} />}
        renderItem={({ item }) => (
          <View style={styles.person} accessible accessibilityLabel={[item.name, item.role].filter(Boolean).join(', ')}>
            <View style={styles.photo}>
              {item.photo ? <Image source={{ uri: item.photo }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
                : <Icon name="person" size={24} color={colors.textTertiary} />}
            </View>
            <AppText variant="caption" center numberOfLines={2} style={styles.bold}>{item.name}</AppText>
            {!!item.role && <AppText variant="caption" center numberOfLines={2} color={colors.textSecondary}>{item.role}</AppText>}
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  center: { justifyContent: 'center', padding: space.lg },
  statusBand: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: colors.background },
  backdrop: { aspectRatio: 4 / 3, backgroundColor: colors.surface },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(11, 10, 18, 0.35)' },
  head: { flexDirection: 'row', gap: space.md, paddingHorizontal: space.md, marginTop: -48, alignItems: 'flex-end' },
  poster: { width: 100, height: 150, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  headText: { flex: 1, gap: space.xxs, paddingBottom: space.xxs },
  body: { padding: space.md, gap: space.lg },
  gap: { gap: space.sm },
  more: { marginTop: space.xxs },
  group: { gap: space.xxs },
  caps: { marginLeft: space.md },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden' },
  prow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 60, paddingHorizontal: space.md, paddingVertical: space.xs },
  logo: { width: 32, height: 32, borderRadius: 9, overflow: 'hidden', backgroundColor: colors.surface3, alignItems: 'center', justifyContent: 'center' },
  provText: { flex: 1, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  tag: { backgroundColor: colors.brandSoft, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  go: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  bleed: { marginHorizontal: -space.md },
  bleedContent: { paddingHorizontal: space.md },
  person: { width: 84, alignItems: 'center', gap: 2 },
  photo: { width: 72, height: 72, borderRadius: 36, overflow: 'hidden', backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center', marginBottom: space.xxs },
  bold: { fontWeight: '600' },
});
