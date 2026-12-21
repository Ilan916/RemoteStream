// Bloc « Ma bibliothèque » de la fiche d'un titre (Recherche et Bibliothèque) :
//  • pas encore dans la bibliothèque : « Je l'ai vu » et « À voir » ;
//  • déjà dedans : liste (Vu · En cours · À voir), note, coup de cœur, date du dernier visionnage,
//    avis court et « Retirer ». Chaque geste est enregistré aussitôt.
import DateTimePicker from '@react-native-community/datetimepicker';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';

import Icon from '@/components/Icon';
import Segmented from '@/components/Segmented';
import { AppText, Button, Field, Skeleton } from '@/components/ui';
import type { MediaType } from '@/features/catalog/catalog';
import { StarsInput } from '@/features/library/components/Stars';
import { LISTS, useLibraryActions, useLibraryTitle, type TitlePatch } from '@/features/library/titles';
import { useI18n } from '@/i18n';
import { colors, radius, space, touch } from '@/theme/tokens';

export type TitleInfo = { title: string; year: string | null; poster: string | null; backdrop: string | null; seasons: number | null };

export default function LibraryPanel({ type, id, info }: { type: MediaType; id: number; info: TitleInfo | null }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const item = useLibraryTitle(type, id);
  const { save, remove } = useLibraryActions(type, id);
  const [pickDate, setPickDate] = useState(false); // Android : la date s'ouvre dans une fenêtre

  const d = item.data;
  const send = (patch: TitlePatch, add = false) => save.mutate({ patch, add }, { onError: () => Alert.alert(t('library.error')) });

  const display = info ? { title: info.title.slice(0, 200) || null, year: info.year, poster: info.poster, backdrop: info.backdrop } : {};
  const now = () => new Date().toISOString();

  if (item.isPending) return <Skeleton width="100%" height={56} radius={radius.md} />;

  if (!d) {
    return (
      <View style={styles.actions}>
        <Button title={t('library.seenIt')} icon="check" style={styles.flex} disabled={!info}
          onPress={() => send({ ...display, status: 'watched', last_watched_at: now(), seen_season: info?.seasons ?? null }, true)} />
        <Button title={t('library.addWatchlist')} icon="bookmark" kind="secondary" style={styles.flex} disabled={!info}
          onPress={() => send({ ...display, status: 'watchlist' }, true)} />
      </View>
    );
  }

  const watchedAt = d.last_watched_at ? new Date(d.last_watched_at) : null;
  const confirmRemove = () => Alert.alert(t('library.removeConfirm', { title: d.title ?? info?.title ?? '' }), t('library.removeText'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('library.remove'), style: 'destructive', onPress: () => remove().catch(() => Alert.alert(t('library.error'))) },
  ]);

  return (
    <View style={styles.card}>
      <Segmented values={LISTS.map((s) => t(`library.lists.${s}`))} index={LISTS.indexOf(d.status)} label={t('library.list')}
        onChange={(i) => {
          const status = LISTS[i];
          send({ status, ...(status === 'watched' && !d.last_watched_at ? { last_watched_at: now() } : {}) });
        }} />

      {d.status !== 'watchlist' && (
        <View style={styles.rateRow}>
          <StarsInput rating={d.rating} onChange={(rating) => send({ rating, ask_rating: false })} />
          <Pressable
            onPress={() => { Haptics.selectionAsync().catch(() => {}); send({ liked: !d.liked }); }}
            accessibilityRole="switch" accessibilityState={{ checked: d.liked }} accessibilityLabel={t('library.liked')}
            style={styles.heart}>
            <Icon name={d.liked ? 'heartFill' : 'heart'} size={26} color={d.liked ? colors.danger : colors.textTertiary} />
          </Pressable>
        </View>
      )}

      {d.status === 'watched' && (
        <View style={styles.dateRow}>
          <AppText variant="subhead" color={colors.textSecondary}>{t('library.lastWatched')}</AppText>
          {Platform.OS === 'ios' ? (
            <DateTimePicker value={watchedAt ?? new Date()} mode="date" display="compact" maximumDate={new Date()} locale={locale}
              themeVariant="dark" accentColor={colors.tint}
              onValueChange={(_e, date) => send({ last_watched_at: date.toISOString() })} />
          ) : (
            <>
              <Pressable onPress={() => setPickDate(true)} accessibilityRole="button" style={styles.dateBtn}>
                <AppText variant="body" color={colors.brandLight}>{(watchedAt ?? new Date()).toLocaleDateString(locale)}</AppText>
              </Pressable>
              {pickDate && (
                <DateTimePicker value={watchedAt ?? new Date()} mode="date" maximumDate={new Date()}
                  onValueChange={(_e, date) => { setPickDate(false); send({ last_watched_at: date.toISOString() }); }}
                  onDismiss={() => setPickDate(false)} />
              )}
            </>
          )}
        </View>
      )}

      {d.status !== 'watchlist' && <ReviewField saved={d.review ?? ''} onSave={(review) => send({ review })} />}

      {/* Lien en violet clair : le violet de la marque n'est pas assez contrasté sur une carte */}
      <Pressable onPress={() => router.push({ pathname: '/relink', params: { fromType: type, fromId: String(id), q: d.title ?? info?.title ?? '' } })}
        accessibilityRole="button" style={styles.link}>
        <AppText variant="subhead" color={colors.brandLight}>{t('library.relink.wrong')}</AppText>
      </Pressable>
      <Button title={t('library.remove')} kind="danger" icon="trash" onPress={confirmRemove} style={styles.remove} />
    </View>
  );
}

// Avis : enregistré après une courte pause dans la frappe, et en quittant le champ. Le brouillon
// vit dans ce composant, qui n'existe que tant que le titre est dans la bibliothèque.
function ReviewField({ saved, onSave }: { saved: string; onSave: (review: string | null) => void }) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<string | null>(null);
  const [tried, setTried] = useState<string | null>(null); // dernier envoi : pas de nouvel essai en boucle après un échec
  const text = draft?.trim() ?? null;
  const pending = text != null && text !== saved && text !== tried;
  const commit = () => {
    if (!pending) return;
    setTried(text);
    onSave(text || null);
  };
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(commit, 800);
    return () => clearTimeout(timer);
  });
  return (
    <Field label={t('library.review')} placeholder={t('library.reviewPlaceholder')} value={draft ?? saved}
      onChangeText={setDraft} onBlur={commit} multiline maxLength={500} textAlignVertical="top" style={styles.review} />
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: space.sm },
  flex: { flex: 1 },
  card: { gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface },
  rateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heart: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: touch.min },
  dateBtn: { minHeight: touch.min, justifyContent: 'center' },
  review: { minHeight: 88, paddingTop: space.sm },
  remove: { alignSelf: 'center' },
  link: { alignSelf: 'center', minHeight: touch.min, justifyContent: 'center' },
});
