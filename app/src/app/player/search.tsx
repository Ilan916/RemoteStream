// Recherche dans la plateforme ouverte sur l'ordinateur : la requête est tapée sur la page,
// les résultats lisibles reviennent avec leurs images, et un toucher ouvre le bon titre.
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';

import { AppText, Button, Field } from '@/components/ui';
import { useI18n } from '@/i18n';
import { useRemote, type Results } from '@/features/remote/remote';
import { serviceName } from '@/features/catalog/services';
import { colors, radius, space } from '@/theme/tokens';

export default function PlatformSearch() {
  const { t } = useI18n();
  const router = useRouter();
  const { status, results, send, watch } = useRemote();
  // Ouvert depuis « Choisis le bon titre » : les résultats déjà relevés sur la plateforme
  const { choose } = useLocalSearchParams<{ choose?: string }>();
  const [q, setQ] = useState(choose ? watch?.title ?? '' : '');
  // Résultats d'avant la recherche : on attend qu'ils changent
  const [before, setBefore] = useState<Results | undefined>(undefined);
  const svc = serviceName(status.site);
  const waiting = before !== undefined && results === before;
  const shown = before !== undefined ? (waiting ? null : results) : choose ? results : null;

  function submit() {
    const query = q.trim();
    if (!query || !status.site) return;
    if (send('search', { q: query }) === 'ok') setBefore(results);
  }

  // La liste est la racine de la feuille (formSheet iOS) : une liste placée sous d'autres éléments
  // y est mal mesurée et passait par-dessus le titre et le champ. En-tête = titre, champ, bouton.
  const header = (
    <View style={styles.header}>
      <AppText variant="title" accessibilityRole="header">
        {choose ? t('watch.choose_result') : svc ? t('contextSearch.title', { service: svc }) : t('player.search')}
      </AppText>
      {!status.site ? (
        <AppText variant="body" color={colors.textSecondary}>{t('contextSearch.chooseFirst')}</AppText>
      ) : (
        <Field
          label={t('player.search')}
          value={q}
          onChangeText={setQ}
          placeholder={t('contextSearch.placeholder')}
          returnKeyType="search"
          onSubmitEditing={submit}
          autoFocus={!choose}
          autoCorrect={false}
        />
      )}
      {!!status.site && <Button title={t('player.search')} icon="search" disabled={!q.trim()} loading={waiting} onPress={submit} />}
      {waiting && (
        <View style={styles.state}>
          <ActivityIndicator color={colors.tint} />
          <AppText variant="subhead" color={colors.textSecondary}>{t('contextSearch.searching')}</AppText>
        </View>
      )}
      {shown && !shown.items.length && <AppText variant="subhead" color={colors.textSecondary}>{t('contextSearch.noResults')}</AppText>}
    </View>
  );

  return (
    <FlatList
      style={styles.root}
      data={shown?.items ?? []}
      keyExtractor={(it) => String(it.i)}
      numColumns={2}
      ListHeaderComponent={header}
      columnWrapperStyle={{ gap: space.sm }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      renderItem={({ item }) => (
        <Pressable
          onPress={() => { if (send('pick', { i: item.i }) === 'ok') router.back(); }}
          accessibilityRole="button"
          accessibilityLabel={item.label}
          style={({ pressed }) => [styles.result, pressed && { opacity: 0.7 }]}>
          <View style={styles.thumb}>
            {!!item.img && <Image source={{ uri: item.img }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />}
          </View>
          <AppText variant="footnote" numberOfLines={2}>{item.label}</AppText>
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: space.md, paddingTop: space.lg, paddingBottom: space.xl, gap: space.md },
  header: { gap: space.md },
  state: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  result: { flex: 1, gap: space.xxs },
  thumb: { aspectRatio: 16 / 9, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.surface3 },
});
