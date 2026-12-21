// Arrivée (socle) : logo et nom. Les connexions Google et e-mail arrivent à l'étape Connexion.
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText, Button } from '@/components/ui';
import { useI18n } from '@/i18n';
import { colors, space } from '@/theme/tokens';

export default function Welcome() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom + space.lg }]}>
      <View style={styles.hero}>
        <Image source={require('@/assets/branding/logo.png')} style={styles.logo} contentFit="contain" accessibilityIgnoresInvertColors />
        <AppText variant="largeTitle" center>playremo</AppText>
        <AppText variant="body" color={colors.textSecondary} center>{t('launch.tagline')}</AppText>
      </View>
      <View style={styles.actions}>
        <Button title={t('auth.continueGoogle')} kind="secondary" disabled />
        <Button title={t('auth.continueEmail')} disabled />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, paddingHorizontal: space.lg },
  hero: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm },
  logo: { width: 96, height: 96, marginBottom: space.sm },
  actions: { gap: space.sm },
});
