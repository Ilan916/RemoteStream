// Télécommande plein écran : en-tête (ordinateur et état), bandeau hors ligne ou « Contrôlé
// par … », et deux modes. On passe en Lecture quand une vidéo démarre sur l'ordinateur, et on
// revient à la Télécommande quand on en sort. Les panneaux sont dans features/remote/components.
import { useNavigation } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Icon from '@/components/Icon';
import { AppText } from '@/components/ui';
import { serviceName } from '@/features/catalog/services';
import ControlBanner from '@/features/remote/components/ControlBanner';
import ModeSwitch, { type Mode } from '@/features/remote/components/ModeSwitch';
import PlaybackPanel from '@/features/remote/components/PlaybackPanel';
import RemotePanel from '@/features/remote/components/RemotePanel';
import WatchBanner from '@/features/remote/components/WatchBanner';
import { useRemote } from '@/features/remote/remote';
import { useI18n } from '@/i18n';
import { colors, space, touch } from '@/theme/tokens';

export default function Player() {
  const { t } = useI18n();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { target, connected, control, status } = useRemote();
  const [mode, setMode] = useState<Mode>(status.inPlayer ? 'play' : 'remote');

  // Une vidéo démarre → Lecture ; on en sort → Télécommande
  const wasInPlayer = useRef(!!status.inPlayer);
  useEffect(() => {
    const now = !!status.inPlayer;
    if (now !== wasInPlayer.current) setMode(now ? 'play' : 'remote');
    wasInPlayer.current = now;
  }, [status.inPlayer]);

  const live = connected && control === 'mine';

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom + space.sm }]}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('player.close')} style={styles.headerBtn}>
          <Icon name="chevronDown" size={20} color={colors.text} />
        </Pressable>
        <View style={styles.headerText}>
          <AppText variant="headline" numberOfLines={1} center>{target?.name ?? t('player.noComputer')}</AppText>
          <View style={styles.statusLine}>
            <View style={[styles.dot, { backgroundColor: live ? colors.success : colors.warning }]} />
            <AppText variant="footnote" color={colors.textSecondary} numberOfLines={1}>
              {!connected ? t('player.offline') : serviceName(status.site) || t('player.ready')}
            </AppText>
          </View>
        </View>
        <View style={styles.headerBtn} />
      </View>

      <ControlBanner />
      <WatchBanner />
      <ModeSwitch mode={mode} onChange={setMode} />

      {/* En mode Télécommande, pas de défilement : les glissés verticaux vont au pavé */}
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false} scrollEnabled={mode === 'play'}>
        {mode === 'remote' ? <RemotePanel disabled={!live} /> : <PlaybackPanel disabled={!live} />}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm, paddingTop: space.md, gap: space.xs },
  headerBtn: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
  headerText: { flex: 1, alignItems: 'center' },
  statusLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  body: { padding: space.md, paddingTop: space.lg },
});
