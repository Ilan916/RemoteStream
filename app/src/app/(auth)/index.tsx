// Arrivée : logo, nom, promesse, puis Google ou e-mail. La présentation passe avant, une seule fois.
import { Image } from 'expo-image';
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText, Button } from '@/components/ui';
import { useI18n } from '@/i18n';
import { authMessage, isOnboarded, signInWithGoogle } from '@/features/auth/auth';
import { colors, space } from '@/theme/tokens';

export default function Welcome() {
  const { t } = useI18n();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!isOnboarded()) return <Redirect href="/onboarding" />;

  async function google() {
    setError('');
    setBusy(true);
    const { error: e, cancelled } = await signInWithGoogle().catch((err: Error) => ({ error: err, cancelled: false }));
    setBusy(false);
    if (e && !cancelled) setError(authMessage(e));
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom + space.md }]}>
      <View style={styles.hero}>
        <Image source={require('@/assets/branding/logo.png')} style={styles.logo} contentFit="contain" accessibilityIgnoresInvertColors />
        <AppText variant="largeTitle" center accessibilityRole="header">playremo</AppText>
        <AppText variant="body" color={colors.textSecondary} center>{t('launch.tagline')}</AppText>
      </View>
      <View style={styles.actions}>
        <Button title={t('auth.continueGoogle')} kind="secondary" icon="globe" loading={busy} onPress={google} />
        <Button title={t('auth.continueEmail')} icon="mail" disabled={busy} onPress={() => router.push('/email')} />
        {!!error && <AppText variant="footnote" color={colors.danger} center accessibilityLiveRegion="polite">{error}</AppText>}
        <AppText variant="caption" color={colors.textTertiary} center style={styles.legal}>{t('auth.welcomeLegal')}</AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, paddingHorizontal: space.lg },
  hero: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm },
  logo: { width: 96, height: 96, marginBottom: space.sm },
  actions: { gap: space.sm },
  legal: { marginTop: space.xs, paddingHorizontal: space.md },
});
