// Mini-lecteur au-dessus de la barre d'onglets : ordinateur, ce qui passe, lecture/pause.
// Un toucher ouvre la télécommande (ou l'appairage s'il n'y a pas encore d'ordinateur).
// Deux instances peuvent exister (placement normal / « inline ») : l'état vient de useRemote.
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import Icon, { type IconName } from '@/components/Icon';
import { AppText } from '@/components/ui';
import { useI18n } from '@/i18n';
import { splitTitle } from '@/features/remote/format';
import { useRemote } from '@/features/remote/remote';
import { serviceName } from '@/features/catalog/services';
import { colors, radius, space, touch } from '@/theme/tokens';

export default function MiniPlayer({ inline = false }: { inline?: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const { ready, target, connected, control, holderName, status, send } = useRemote();

  let icon: IconName = 'computer';
  let tone: string = colors.tint;
  let title: string;
  let sub: string;
  let art = '';
  let canPlay = false;
  if (!ready) {
    title = t('player.connecting');
    sub = '';
  } else if (!target) {
    title = t('player.noComputer');
    sub = t('player.pairHint');
  } else if (!connected) {
    title = target.name;
    sub = t('player.offline');
    icon = 'wifiOff';
    tone = colors.warning;
  } else if (control !== 'mine') {
    title = target.name;
    sub = control === 'other' ? t('player.controlledBy', { name: holderName || t('player.another') }) : t('player.free');
    icon = 'lock';
    tone = colors.warning;
  } else {
    const svc = serviceName(status.site);
    if (status.hasVideo && status.title) {
      [title, sub] = splitTitle(status.title);
      sub ||= svc;
      art = (status.inPlayer && status.artwork) || '';
      canPlay = true;
    } else {
      title = target.name;
      sub = svc ? t('player.browsing', { service: svc }) : t('player.ready');
    }
    icon = 'remote';
  }
  const playing = canPlay && !status.paused;

  return (
    <View style={styles.root}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[title, sub].filter(Boolean).join(', ')}
        accessibilityHint={target ? t('player.open') : t('player.pairHint')}
        onPress={() => router.push(target ? '/player' : '/pair')}
        style={({ pressed }) => [styles.main, pressed && { opacity: 0.7 }]}>
        {art ? (
          <Image source={{ uri: art }} style={styles.art} contentFit="cover" accessibilityIgnoresInvertColors />
        ) : (
          <View style={styles.icon}><Icon name={icon} size={18} color={tone} /></View>
        )}
        <View style={styles.text}>
          <AppText variant="subhead" numberOfLines={1} maxFontSizeMultiplier={1.3} style={styles.bold}>{title}</AppText>
          {!inline && !!sub && <AppText variant="footnote" color={colors.textSecondary} numberOfLines={1} maxFontSizeMultiplier={1.3}>{sub}</AppText>}
        </View>
      </Pressable>
      {canPlay ? (
        <Pressable
          onPress={() => send('playpause')}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={playing ? t('player.pause') : t('player.play')}
          style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]}>
          <Icon name={playing ? 'pause' : 'play'} size={22} color={colors.text} />
        </Pressable>
      ) : (
        <View style={styles.chevron}><Icon name="chevronRight" size={14} color={colors.textTertiary} /></View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: touch.min },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: space.md, minHeight: touch.min },
  icon: { width: 32, height: 32, borderRadius: 9, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  art: { width: 40, height: 40, borderRadius: radius.sm - 4, backgroundColor: colors.surface3 },
  text: { flex: 1 },
  bold: { fontWeight: '600' },
  action: { width: touch.min + 4, height: touch.min + 4, alignItems: 'center', justifyContent: 'center', marginRight: space.xs },
  chevron: { paddingHorizontal: space.md },
});
