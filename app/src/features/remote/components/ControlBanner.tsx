// Bandeau du lecteur : ordinateur hors ligne, ou piloté par un autre téléphone (avec reprise).
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import Icon from '@/components/Icon';
import { AppText, Button } from '@/components/ui';
import { useRemote } from '@/features/remote/remote';
import { useI18n } from '@/i18n';
import { colors, radius, space, touch } from '@/theme/tokens';

export default function ControlBanner() {
  const { t } = useI18n();
  const { target, connected, control, holderName, takeControl } = useRemote();
  const [busy, setBusy] = useState(false);
  if (!target || (connected && control === 'mine')) return null;
  if (!connected) {
    return (
      <View style={[styles.banner, styles.row]} accessibilityLiveRegion="polite">
        <Icon name="wifiOff" size={20} color={colors.warning} />
        <View style={styles.text}>
          <AppText variant="subhead" style={styles.bold}>{t('player.offline')}</AppText>
          <AppText variant="footnote" color={colors.textSecondary}>{t('player.offlineHint')}</AppText>
        </View>
      </View>
    );
  }
  return (
    <View style={styles.banner} accessibilityLiveRegion="polite">
      <View style={styles.row}>
        <Icon name="lock" size={20} color={colors.warning} />
        <View style={styles.text}>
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
        style={styles.button}
        onPress={async () => { setBusy(true); await takeControl(); setBusy(false); }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { gap: space.sm, marginHorizontal: space.md, marginTop: space.sm, padding: space.sm, borderRadius: radius.md, backgroundColor: 'rgba(255, 159, 10, 0.12)' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  text: { flex: 1, gap: 2 },
  button: { minHeight: touch.min },
  bold: { fontWeight: '600' },
});
