// Mode Lecture : image, titre, progression, ±10 s, lecture/pause, passer, épisode suivant,
// plein écran, et accès à Audio et sous-titres (Netflix pendant la lecture).
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import Icon from '@/components/Icon';
import { AppText } from '@/components/ui';
import { serviceName } from '@/features/catalog/services';
import { RoundButton, Tile } from '@/features/remote/components/Controls';
import { fmtTime, splitTitle } from '@/features/remote/format';
import { useRemote } from '@/features/remote/remote';
import { useI18n } from '@/i18n';
import { colors, radius, space } from '@/theme/tokens';

export default function PlaybackPanel({ disabled }: { disabled: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const { send, status } = useRemote();
  const svc = serviceName(status.site);

  let title: string;
  let sub: string;
  if (status.hasVideo && status.title) [title, sub] = splitTitle(status.title);
  else if (status.focused) [title, sub] = [status.focused, t('player.selection', { service: svc })];
  else if (svc) [title, sub] = [svc, t('player.browsing', { service: svc })];
  else [title, sub] = [t('player.nothing'), t('player.nothingHint')];
  sub ||= svc;

  const art = (status.inPlayer && status.artwork) || '';
  const known = !!status.hasVideo && (status.duration ?? 0) > 0;
  const pct = known ? Math.min(100, ((status.currentTime ?? 0) / (status.duration ?? 1)) * 100) : 0;
  const playing = !!status.hasVideo && !status.paused;
  const skip = status.inPlayer && status.can?.skip;
  const tracksOk = !!(status.inPlayer && status.can?.tracks);

  return (
    <View style={[styles.panel, disabled && { opacity: 0.45 }]} pointerEvents={disabled ? 'none' : 'auto'}>
      <View style={styles.artBox}>
        {art ? <Image source={{ uri: art }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} accessibilityIgnoresInvertColors />
          : <Icon name="film" size={48} color={colors.textTertiary} />}
      </View>
      <View style={styles.titles}>
        <AppText variant="title" numberOfLines={2}>{title}</AppText>
        {!!sub && <AppText variant="subhead" color={colors.textSecondary} numberOfLines={1}>{sub}</AppText>}
      </View>

      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={known ? t('player.progress', { cur: fmtTime(status.currentTime), dur: fmtTime(status.duration) }) : fmtTime(status.currentTime)}>
        <View style={styles.track}><View style={[styles.fill, { width: `${pct}%` }]} /></View>
        <View style={styles.times}>
          <AppText variant="caption" color={colors.textSecondary}>{status.hasVideo ? fmtTime(status.currentTime) : '0:00'}</AppText>
          <AppText variant="caption" color={colors.textSecondary}>{known ? fmtTime(status.duration) : ''}</AppText>
        </View>
      </View>

      <View style={styles.transport}>
        <RoundButton icon="rewind10" label={t('player.rewind')} size={60} iconSize={26} onPress={() => send('seek', { delta: -10 })} />
        <RoundButton icon={playing ? 'pause' : 'play'} label={playing ? t('player.pause') : t('player.play')} size={80} iconSize={32} primary onPress={() => send('playpause')} />
        <RoundButton icon="forward10" label={t('player.forward')} size={60} iconSize={26} onPress={() => send('seek', { delta: 10 })} />
      </View>

      <View style={styles.tiles}>
        <Tile icon="skipForward" label={skip === 'recap' ? t('player.skipRecap') : skip ? t('player.skipIntro') : t('player.skipNothing')} disabled={!skip} onPress={() => send('skip')} />
        <Tile icon="nextEpisode" label={t('player.next')} onPress={() => send('next')} />
        <Tile icon="fullscreen" label={t('player.fullscreen')} onPress={() => send('fullscreen')} />
      </View>

      <Pressable
        onPress={() => router.push('/player/tracks')}
        disabled={!tracksOk}
        accessibilityRole="button"
        accessibilityState={{ disabled: !tracksOk }}
        style={({ pressed }) => [styles.tracksRow, pressed && { backgroundColor: colors.surface3 }, !tracksOk && { opacity: 0.5 }]}>
        <Icon name="captions" size={20} color={colors.tint} />
        <View style={{ flex: 1 }}>
          <AppText variant="body">{t('player.tracks')}</AppText>
          {!tracksOk && <AppText variant="footnote" color={colors.textSecondary}>{t('player.tracksUnavailable')}</AppText>}
        </View>
        <Icon name="chevronRight" size={14} color={colors.textTertiary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space.lg },
  artBox: { aspectRatio: 16 / 9, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  titles: { gap: space.xxs },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.surface3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.tint },
  times: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.xxs },
  transport: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xl },
  tiles: { flexDirection: 'row', gap: space.xs },
  tracksRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 56, paddingHorizontal: space.md, borderRadius: radius.md, backgroundColor: colors.surface },
});
