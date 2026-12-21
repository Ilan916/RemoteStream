// Télécommande plein écran. Deux modes : « Télécommande » (pavé tactile, retour, accueil,
// loupe, volume) et « Lecture » (image, progression, ±10 s, passer, épisode suivant, plein
// écran, audio et sous-titres). On passe en Lecture quand une vidéo démarre sur l'ordinateur,
// et on revient à la télécommande quand on en sort. Bandeau si l'ordinateur est hors ligne
// ou piloté par un autre téléphone.
import { Image } from 'expo-image';
import { useNavigation, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Icon, { type IconName } from '@/components/Icon';
import { AppText, Button } from '@/components/ui';
import { useI18n } from '@/i18n';
import { fmtTime, splitTitle, useRemote } from '@/lib/remote';
import { serviceName } from '@/lib/services';
import { colors, radius, space, touch } from '@/theme/tokens';

type Mode = 'remote' | 'play';

export default function Player() {
  const { t } = useI18n();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const remote = useRemote();
  const { target, connected, control, status } = remote;
  const [mode, setMode] = useState<Mode>(status.inPlayer ? 'play' : 'remote');

  // Une vidéo démarre → Lecture ; on en sort → Télécommande
  const wasInPlayer = useRef(!!status.inPlayer);
  useEffect(() => {
    const now = !!status.inPlayer;
    if (now !== wasInPlayer.current) setMode(now ? 'play' : 'remote');
    wasInPlayer.current = now;
  }, [status.inPlayer]);

  const svc = serviceName(status.site);
  const live = connected && control === 'mine';

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom + space.sm }]}>
      {/* En-tête : fermer, ordinateur et état */}
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('player.close')} style={styles.headerBtn}>
          <Icon name="chevronDown" size={20} color={colors.text} />
        </Pressable>
        <View style={styles.headerText}>
          <AppText variant="headline" numberOfLines={1} center>{target?.name ?? t('player.noComputer')}</AppText>
          <View style={styles.statusLine}>
            <View style={[styles.dot, { backgroundColor: live ? colors.success : colors.warning }]} />
            <AppText variant="footnote" color={colors.textSecondary} numberOfLines={1}>
              {!connected ? t('player.offline') : svc || t('player.ready')}
            </AppText>
          </View>
        </View>
        <View style={styles.headerBtn} />
      </View>

      <ControlBanner />

      <ModeSwitch mode={mode} onChange={setMode} />

      {/* En mode Télécommande, pas de défilement : les glissés verticaux vont au pavé */}
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false} scrollEnabled={mode === 'play'}>
        {mode === 'remote' ? <RemotePanel disabled={!live} /> : <PlaybackPanel disabled={!live} />}
      </ScrollView>
    </View>
  );
}

// ---------- Bandeau : hors ligne, contrôlé par un autre, ou libre ----------
function ControlBanner() {
  const { t } = useI18n();
  const { target, connected, control, holderName, takeControl } = useRemote();
  const [busy, setBusy] = useState(false);
  if (!target || (connected && control === 'mine')) return null;
  if (!connected) {
    return (
      <View style={styles.banner} accessibilityLiveRegion="polite">
        <Icon name="wifiOff" size={20} color={colors.warning} />
        <View style={styles.bannerText}>
          <AppText variant="subhead" style={styles.bold}>{t('player.offline')}</AppText>
          <AppText variant="footnote" color={colors.textSecondary}>{t('player.offlineHint')}</AppText>
        </View>
      </View>
    );
  }
  return (
    <View style={[styles.banner, styles.bannerColumn]} accessibilityLiveRegion="polite">
      <View style={styles.bannerRow}>
        <Icon name="lock" size={20} color={colors.warning} />
        <View style={styles.bannerText}>
          <AppText variant="subhead" style={styles.bold}>
            {control === 'other' ? t('player.controlledBy', { name: holderName || t('player.another') }) : t('player.free')}
          </AppText>
          {control === 'other' && <AppText variant="footnote" color={colors.textSecondary}>{t('player.controlledHint')}</AppText>}
        </View>
      </View>
      <Button
        title={t('player.takeControl')}
        kind="secondary"
        loading={busy}
        style={styles.bannerBtn}
        onPress={async () => { setBusy(true); await takeControl(); setBusy(false); }}
      />
    </View>
  );
}

// ---------- Choix du mode ----------
function ModeSwitch({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  const { t } = useI18n();
  const items: [Mode, string][] = [['remote', t('player.remote')], ['play', t('player.playback')]];
  return (
    <View style={styles.segment} accessibilityRole="tablist">
      {items.map(([m, label]) => (
        <Pressable
          key={m}
          onPress={() => onChange(m)}
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === m }}
          style={[styles.segmentItem, mode === m && styles.segmentOn]}>
          <AppText variant="subhead" color={mode === m ? colors.text : colors.textSecondary} style={styles.bold}>{label}</AppText>
        </Pressable>
      ))}
    </View>
  );
}

// ---------- Bouton rond ----------
function RoundButton({ icon, label, onPress, size = 56, iconSize = 22, disabled, primary }: {
  icon: IconName; label: string; onPress: () => void; size?: number; iconSize?: number; disabled?: boolean; primary?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.round,
        { width: size, height: size, borderRadius: size / 2 },
        primary && { backgroundColor: colors.brand },
        pressed && { opacity: 0.6, transform: [{ scale: 0.96 }] },
        disabled && { opacity: 0.4 },
      ]}>
      <Icon name={icon} size={iconSize} color={primary ? colors.onBrand : colors.text} />
    </Pressable>
  );
}

// ---------- Mode Télécommande ----------
function RemotePanel({ disabled }: { disabled: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const { send, status } = useRemote();
  const nav = (dir: 'up' | 'down' | 'left' | 'right') => send('nav', { dir });

  // Glisser sur le pavé = se déplacer ; les flèches et le bouton central restent de vrais boutons
  const swipe = Gesture.Pan().runOnJS(true).minDistance(24).enabled(!disabled).onEnd((e) => {
    const { translationX: x, translationY: y } = e;
    if (Math.abs(x) > Math.abs(y)) nav(x > 0 ? 'right' : 'left');
    else nav(y > 0 ? 'down' : 'up');
  });

  const arrow = (dir: 'up' | 'down' | 'left' | 'right', icon: IconName, style: object) => (
    <Pressable
      onPress={() => nav(dir)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={t(`player.${dir}`)}
      hitSlop={6}
      style={({ pressed }) => [styles.arrow, style, pressed && { opacity: 0.5 }]}>
      <Icon name={icon} size={22} color={colors.textSecondary} />
    </Pressable>
  );

  return (
    <View style={[styles.panel, disabled && { opacity: 0.45 }]} pointerEvents={disabled ? 'none' : 'auto'}>
      <GestureDetector gesture={swipe}>
        <View style={styles.pad} accessibilityHint={t('player.padHint')}>
          {arrow('up', 'chevronUp', styles.arrowUp)}
          {arrow('down', 'chevronDown', styles.arrowDown)}
          {arrow('left', 'chevronLeft', styles.arrowLeft)}
          {arrow('right', 'chevronRight', styles.arrowRight)}
          <Pressable
            onPress={() => send('ok')}
            accessibilityRole="button"
            accessibilityLabel={t('player.ok')}
            style={({ pressed }) => [styles.ok, pressed && { backgroundColor: colors.surface3, transform: [{ scale: 0.97 }] }]}>
            <AppText variant="headline" color={colors.textSecondary}>OK</AppText>
          </Pressable>
        </View>
      </GestureDetector>
      <AppText variant="footnote" color={colors.textTertiary} center>{t('player.padHint')}</AppText>

      <View style={styles.row}>
        <RoundButton icon="back" label={t('player.back')} onPress={() => send('back')} />
        <RoundButton icon="home" label={t('player.home')} disabled={!status.site} onPress={() => send('open', { service: status.site })} />
        <RoundButton icon="search" label={t('player.search')} disabled={!status.site} onPress={() => router.push('/player/search')} />
      </View>
      <View style={styles.row}>
        <RoundButton icon={status.muted ? 'speakerOff' : 'speaker'} label={status.muted ? t('player.unmute') : t('player.mute')} onPress={() => send('mute')} />
        <RoundButton icon="minus" label={t('player.volDown')} onPress={() => send('volume', { delta: -0.1 })} />
        <RoundButton icon="plus" label={t('player.volUp')} onPress={() => send('volume', { delta: 0.1 })} />
      </View>
    </View>
  );
}

// ---------- Mode Lecture ----------
function PlaybackPanel({ disabled }: { disabled: boolean }) {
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

function Tile({ icon, label, onPress, disabled }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.tile, pressed && { backgroundColor: colors.surface3 }, disabled && { opacity: 0.4 }]}>
      <Icon name={icon} size={22} color={colors.text} />
      <AppText variant="caption" center numberOfLines={2} style={styles.bold}>{label}</AppText>
    </Pressable>
  );
}

const PAD = 248;
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm, paddingTop: space.md, gap: space.xs },
  headerBtn: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
  headerText: { flex: 1, alignItems: 'center' },
  statusLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  banner: {
    flexDirection: 'row', alignItems: 'center', gap: space.sm, marginHorizontal: space.md, marginTop: space.sm,
    padding: space.sm, borderRadius: radius.md, backgroundColor: 'rgba(255, 159, 10, 0.12)',
  },
  bannerText: { flex: 1, gap: 2 },
  bannerColumn: { flexDirection: 'column', alignItems: 'stretch' },
  bannerRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  bannerBtn: { minHeight: touch.min },
  segment: { flexDirection: 'row', margin: space.md, marginBottom: 0, padding: 3, borderRadius: radius.sm, backgroundColor: colors.surface },
  segmentItem: { flex: 1, minHeight: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm - 3 },
  segmentOn: { backgroundColor: colors.surface3 },
  body: { padding: space.md, paddingTop: space.lg },
  panel: { gap: space.lg },
  pad: {
    width: PAD, height: PAD, alignSelf: 'center', borderRadius: PAD / 2, backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, alignItems: 'center', justifyContent: 'center',
  },
  arrow: { position: 'absolute', width: 64, height: 64, alignItems: 'center', justifyContent: 'center' },
  arrowUp: { top: 4 },
  arrowDown: { bottom: 4 },
  arrowLeft: { left: 4 },
  arrowRight: { right: 4 },
  ok: { width: 100, height: 100, borderRadius: 50, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', justifyContent: 'space-evenly' },
  round: { backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  artBox: {
    aspectRatio: 16 / 9, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surface,
    alignItems: 'center', justifyContent: 'center',
  },
  titles: { gap: space.xxs },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.surface3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.tint },
  times: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.xxs },
  transport: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xl },
  tiles: { flexDirection: 'row', gap: space.xs },
  tile: {
    flex: 1, minHeight: 76, borderRadius: radius.md, backgroundColor: colors.surface, alignItems: 'center',
    justifyContent: 'center', gap: space.xxs, padding: space.xs,
  },
  tracksRow: {
    flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 56, paddingHorizontal: space.md,
    borderRadius: radius.md, backgroundColor: colors.surface,
  },
  bold: { fontWeight: '600' },
});
