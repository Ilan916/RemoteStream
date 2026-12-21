// « Choisir le bon titre » : recherche dans le catalogue (préremplie avec le titre reconnu ou celui de
// la plateforme), puis rattachement du visionnage ou du titre de la bibliothèque au résultat choisi.
// Feuille avec poignée : on la ferme d'un glissé vers le bas.
import { Image } from 'expo-image';
import { useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';

import Icon from '@/components/Icon';
import { AppText, EmptyState, Skeleton } from '@/components/ui';
import { keyOf, useCatalogSearch, type SearchResult } from '@/features/catalog/catalog';
import { useRelink, type RelinkFrom } from '@/features/library/relink';
import { useI18n } from '@/i18n';
import { colors, radius, space } from '@/theme/tokens';

export default function Relink() {
  const { t } = useI18n();
  const navigation = useNavigation();
  const p = useLocalSearchParams<{ contentId?: string; fromType?: 'movie' | 'tv'; fromId?: string; q?: string }>();
  const from: RelinkFrom | null = p.contentId ? { contentId: p.contentId }
    : p.fromType && p.fromId ? { type: p.fromType, id: Number(p.fromId) } : null;
  const [input, setInput] = useState(p.q ?? '');
  const [q, setQ] = useState(input.trim());
  useEffect(() => {
    const timer = setTimeout(() => setQ(input.trim()), 450);
    return () => clearTimeout(timer);
  }, [input]);
  const search = useCatalogSearch(q, null);
  const relink = useRelink();

  function choose(r: SearchResult) {
    if (!from || relink.isPending) return;
    relink.mutate({ from, to: r }, {
      onSuccess: () => navigation.goBack(),
      onError: () => Alert.alert(t('library.error')),
    });
  }

  return (
    <View style={styles.root}>
      <AppText variant="title" accessibilityRole="header">{t('library.relink.title')}</AppText>
      <AppText variant="subhead" color={colors.textSecondary}>{t('library.relink.text')}</AppText>
      <View style={styles.field}>
        <Icon name="search" size={18} color={colors.textSecondary} />
        <TextInput value={input} onChangeText={setInput} placeholder={t('catalog.placeholder')} placeholderTextColor={colors.textTertiary}
          selectionColor={colors.tint} keyboardAppearance="dark" returnKeyType="search" autoCorrect={false} autoFocus
          accessibilityLabel={t('search.title')} style={styles.input} onSubmitEditing={() => setQ(input.trim())} />
      </View>
      {search.isError ? (
        <EmptyState icon="warning" title={t('catalog.errors.provider_down.title')} text={t('catalog.errors.provider_down.text')} />
      ) : q.length >= 2 && search.isPending ? (
        <View style={styles.list}>{[0, 1, 2].map((i) => <Skeleton key={i} width="100%" height={72} radius={radius.md} />)}</View>
      ) : (
        <FlatList
          data={search.data ?? []}
          keyExtractor={keyOf}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.list}
          ListEmptyComponent={q.length >= 2 && !search.isFetching
            ? <EmptyState icon="search" title={t('catalog.noResultTitle')} text={t('catalog.noResultText', { q })} /> : undefined}
          renderItem={({ item: r }) => {
            const meta = [r.year, r.type === 'tv' ? t('catalog.series') : t('catalog.movie')].filter(Boolean).join(' · ');
            return (
              <Pressable onPress={() => choose(r)} disabled={relink.isPending} accessibilityRole="button"
                accessibilityLabel={`${r.title}, ${meta}`} accessibilityHint={t('library.relink.hint')}
                style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface3 }]}>
                <View style={styles.poster}>
                  {r.poster ? <Image source={{ uri: r.poster }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
                    : <Icon name="film" size={16} color={colors.textTertiary} />}
                </View>
                <View style={styles.main}>
                  <AppText variant="body" numberOfLines={2} style={styles.bold}>{r.title || t('common.untitled')}</AppText>
                  <AppText variant="footnote" color={colors.textSecondary}>{meta}</AppText>
                </View>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface, padding: space.md, paddingTop: space.lg, gap: space.xs },
  field: {
    flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 44, paddingHorizontal: space.sm,
    borderRadius: radius.sm, backgroundColor: colors.surface2, marginTop: space.xs,
  },
  input: { flex: 1, minHeight: 44, color: colors.text, fontSize: 17 },
  list: { gap: space.xxs, paddingTop: space.sm, paddingBottom: space.xxl },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.xs, borderRadius: radius.md },
  poster: { width: 44, height: 66, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  main: { flex: 1, gap: 2 },
  bold: { fontWeight: '600' },
});
