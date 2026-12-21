// Scanner du QR code de l'extension, en plein écran. L'autorisation de l'appareil photo est
// expliquée avant la demande du système ; si elle est refusée : Réglages ou saisie du code.
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Icon from '@/components/Icon';
import { AppText, Button } from '@/components/ui';
import { useI18n } from '@/i18n';
import { codeFromScan } from '@/features/devices/code';
import { claimCode } from '@/features/devices/devices';
import { colors, radius, space, touch } from '@/theme/tokens';

export default function PairScan() {
  const { t } = useI18n();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  // Sur iOS, le parcours est une fenêtre modale qui commence sous la barre d'état
  const top = Platform.OS === 'ios' ? space.md : insets.top + space.xs;

  const closeButton = (
    <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.close')}
      style={[styles.close, { top }]}>
      <Icon name="close" size={18} color={colors.text} />
    </Pressable>
  );
  const enterCode = <Button title={t('pair.enterCode')} kind="plain" onPress={() => router.replace('/pair/code')} />;

  async function onScanned({ data }: BarcodeScanningResult) {
    if (locked.current) return;
    locked.current = true;
    const code = codeFromScan(data);
    const unlockLater = (text: string) => {
      setMessage(text);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setTimeout(() => { locked.current = false; }, 2500);
    };
    if (!code) return unlockLater(t('pair.scanBad'));
    setBusy(true);
    setMessage('');
    const res = await claimCode(code);
    setBusy(false);
    if (res.error || !res.device) return unlockLater(res.error ?? '');
    router.replace({ pathname: '/pair/done', params: { name: res.device.name } });
  }

  // Autorisation pas encore connue
  if (!permission) return <View style={styles.root} />;

  // Autorisation à demander (expliquée d'abord) ou refusée
  if (!permission.granted) {
    const denied = !permission.canAskAgain;
    return (
      <View style={[styles.root, styles.ask, { paddingTop: top + 56, paddingBottom: insets.bottom + space.md }]}>
        {closeButton}
        <View style={styles.hero}>
          <View style={styles.art}><Icon name="camera" size={48} color={colors.brandLight} /></View>
          <AppText variant="title" center accessibilityRole="header">{t('pair.cameraTitle')}</AppText>
          <AppText variant="body" color={colors.textSecondary} center>{denied ? t('pair.cameraDeniedText') : t('pair.cameraText')}</AppText>
        </View>
        <View style={styles.actions}>
          {denied
            ? <Button title={t('pair.openSettings')} onPress={() => Linking.openSettings()} />
            : <Button title={t('pair.cameraAllow')} onPress={requestPermission} />}
          {enterCode}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={onScanned} />
      {closeButton}
      <View style={styles.overlay} pointerEvents="none">
        <View style={styles.frame} />
        <View style={styles.hint} accessibilityLiveRegion="polite">
          {busy ? <ActivityIndicator color={colors.text} /> : null}
          <AppText variant="subhead" center style={styles.bold}>{busy ? t('pair.pairing') : message || t('pair.scanHint')}</AppText>
        </View>
      </View>
      <View style={[styles.bottom, { paddingBottom: insets.bottom + space.md }]}>{enterCode}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  ask: { backgroundColor: colors.background, paddingHorizontal: space.lg },
  hero: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm },
  art: { width: 104, height: 104, borderRadius: radius.lg + 8, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center', marginBottom: space.md },
  actions: { gap: space.sm },
  close: {
    position: 'absolute', right: space.md, zIndex: 2, width: touch.min, height: touch.min, borderRadius: touch.min / 2,
    backgroundColor: 'rgba(30, 27, 43, 0.85)', alignItems: 'center', justifyContent: 'center',
  },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: space.lg },
  frame: { width: 240, height: 240, borderRadius: radius.lg, borderWidth: 3, borderColor: colors.brandLight },
  hint: {
    flexDirection: 'row', alignItems: 'center', gap: space.xs, maxWidth: 320,
    backgroundColor: 'rgba(11, 10, 18, 0.8)', borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.sm,
  },
  bottom: { position: 'absolute', left: space.lg, right: space.lg, bottom: 0 },
  bold: { fontWeight: '600' },
});
