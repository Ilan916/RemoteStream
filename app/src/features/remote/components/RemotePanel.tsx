// Mode Télécommande : pavé tactile (glisser = se déplacer, flèches et OK = vrais boutons),
// retour, accueil de la plateforme, loupe, son et volume.
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import Icon, { type IconName } from '@/components/Icon';
import { AppText } from '@/components/ui';
import { RoundButton } from '@/features/remote/components/Controls';
import { useRemote } from '@/features/remote/remote';
import { useI18n } from '@/i18n';
import { colors, space } from '@/theme/tokens';

type Dir = 'up' | 'down' | 'left' | 'right';

export default function RemotePanel({ disabled }: { disabled: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const { send, status } = useRemote();
  const nav = (dir: Dir) => send('nav', { dir });

  const swipe = Gesture.Pan().runOnJS(true).minDistance(24).enabled(!disabled).onEnd((e) => {
    const { translationX: x, translationY: y } = e;
    if (Math.abs(x) > Math.abs(y)) nav(x > 0 ? 'right' : 'left');
    else nav(y > 0 ? 'down' : 'up');
  });

  const arrow = (dir: Dir, icon: IconName, style: object) => (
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
          {arrow('up', 'chevronUp', styles.up)}
          {arrow('down', 'chevronDown', styles.down)}
          {arrow('left', 'chevronLeft', styles.left)}
          {arrow('right', 'chevronRight', styles.right)}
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

const PAD = 248;
const styles = StyleSheet.create({
  panel: { gap: space.lg },
  pad: {
    width: PAD, height: PAD, alignSelf: 'center', borderRadius: PAD / 2, backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, alignItems: 'center', justifyContent: 'center',
  },
  arrow: { position: 'absolute', width: 64, height: 64, alignItems: 'center', justifyContent: 'center' },
  up: { top: 4 },
  down: { bottom: 4 },
  left: { left: 4 },
  right: { right: 4 },
  ok: { width: 100, height: 100, borderRadius: 50, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', justifyContent: 'space-evenly' },
});
