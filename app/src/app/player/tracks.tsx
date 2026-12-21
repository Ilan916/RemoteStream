// Panneau Audio et sous-titres (Netflix pendant la lecture) : listes avec coche, choix immédiat.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import Icon from '@/components/Icon';
import { AppText, Section } from '@/components/ui';
import { useI18n } from '@/i18n';
import { useRemote, type Track } from '@/features/remote/remote';
import { colors, space, touch } from '@/theme/tokens';

export default function Tracks() {
  const { t } = useI18n();
  const { tracks, send } = useRemote();
  // Choix affiché tout de suite ; la prochaine liste de l'extension fait foi
  const [choice, setChoice] = useState<{ list: typeof tracks; audio?: string; subs?: string }>({ list: null });
  const picked = choice.list === tracks ? choice : {};

  useEffect(() => { send('getTracks'); }, [send]);

  function choose(kind: 'audio' | 'subs', tr: Track) {
    if (send('setTrack', { kind, id: tr.id }) !== 'ok') return;
    setChoice((c) => ({ ...(c.list === tracks ? c : {}), list: tracks, [kind]: tr.id }));
    setTimeout(() => send('getTracks'), 2500);
  }

  const row = (kind: 'audio' | 'subs', tr: Track) => {
    const mine = picked[kind as keyof typeof picked] as string | undefined;
    const active = mine ? mine === tr.id : !!tr.active;
    return (
      <Pressable
        key={`${kind}-${tr.id}`}
        onPress={() => choose(kind, tr)}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface3 }]}>
        <AppText variant="body" style={{ flex: 1 }}>{tr.label}</AppText>
        {active && <Icon name="check" size={18} color={colors.tint} />}
      </Pressable>
    );
  };

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <AppText variant="title" accessibilityRole="header">{t('player.tracks')}</AppText>
      {tracks === 'unsupported' ? (
        <AppText variant="body" color={colors.textSecondary}>{t('player.tracksUnavailable')}</AppText>
      ) : !tracks ? (
        <View style={styles.loading}><ActivityIndicator color={colors.tint} /></View>
      ) : (
        <>
          <Section title={t('player.audio')}>{tracks.audio.map((x) => row('audio', x))}</Section>
          <Section title={t('player.subtitles')}>
            {[...tracks.subtitles.filter((x) => x.id === 'none'), ...tracks.subtitles.filter((x) => x.id !== 'none')].map((x) => row('subs', x))}
          </Section>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.md, paddingTop: space.lg, gap: space.md },
  loading: { paddingVertical: space.xl },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: touch.min + 4, paddingHorizontal: space.md },
});
