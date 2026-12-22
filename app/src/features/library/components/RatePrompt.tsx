// Carte « Tu as fini X. Ta note ? » en haut de l'Accueil : le dernier titre fini sans note, une
// seule carte à la fois. Noter ou fermer la fait disparaître pour de bon (ask_rating passe à faux).
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import Icon from '@/components/Icon';
import { AppText } from '@/components/ui';
import { useSession } from '@/features/auth/session';
import { StarsInput } from '@/features/library/components/Stars';
import { useLibraryActions, type LibraryTitle } from '@/features/library/titles';
import { useI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { colors, radius, space, touch } from '@/theme/tokens';

export default function RatePrompt() {
  const uid = useSession().session?.user.id;
  const ask = useQuery({
    queryKey: ['libraryAsk', uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase.from('library_titles').select('tmdb_type, tmdb_id, title, poster, rating')
        .eq('ask_rating', true).is('deleted_at', null).order('last_watched_at', { ascending: false, nullsFirst: false })
        .limit(1).maybeSingle();
      if (error) throw error;
      return data as Pick<LibraryTitle, 'tmdb_type' | 'tmdb_id' | 'title' | 'poster' | 'rating'> | null;
    },
  });
  if (!ask.data) return null;
  return <RateCard key={`${ask.data.tmdb_type}:${ask.data.tmdb_id}`} item={ask.data} />;
}

function RateCard({ item }: { item: Pick<LibraryTitle, 'tmdb_type' | 'tmdb_id' | 'title' | 'poster' | 'rating'> }) {
  const { t } = useI18n();
  const { save } = useLibraryActions(item.tmdb_type, item.tmdb_id);
  const [done, setDone] = useState(false); // disparaît tout de suite, sans attendre le serveur
  if (done) return null;
  const close = (rating?: number | null) => {
    setDone(true);
    save.mutate({ patch: rating === undefined ? { ask_rating: false } : { rating, ask_rating: false } });
  };
  return (
    <View style={styles.card} accessibilityRole="summary">
      <View style={styles.poster}>
        {item.poster ? <Image source={{ uri: item.poster }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
          : <Icon name="film" size={20} color={colors.textTertiary} />}
      </View>
      <View style={styles.main}>
        <AppText variant="subhead" color={colors.textSecondary} numberOfLines={2}>{t('library.ask.title', { title: item.title ?? '' })}</AppText>
        <AppText variant="headline">{t('library.ask.text')}</AppText>
        <StarsInput rating={item.rating} onChange={(r) => close(r)} />
      </View>
      <Pressable onPress={() => close()} accessibilityRole="button" accessibilityLabel={t('library.ask.later')} hitSlop={4} style={styles.close}>
        <Icon name="close" size={16} color={colors.textSecondary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', gap: space.sm, padding: space.sm, borderRadius: radius.md, backgroundColor: colors.surface, alignItems: 'flex-start' },
  poster: { width: 56, aspectRatio: 2 / 3, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  main: { flex: 1, gap: 2 },
  close: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center', marginTop: -space.xs, marginRight: -space.xs },
});
