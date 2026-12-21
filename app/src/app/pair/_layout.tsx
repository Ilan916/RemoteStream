// Parcours « Associe ton ordinateur », présenté en fenêtre modale (glisser vers le bas pour fermer).
import { Stack, useNavigation } from 'expo-router';
import { Pressable } from 'react-native';

import { AppText } from '@/components/ui';
import { useI18n } from '@/i18n';
import { colors } from '@/theme/tokens';

export default function PairLayout() {
  const { t } = useI18n();
  // Ce layout est l'écran « pair » de la pile racine : revenir en arrière ferme toute la fenêtre
  const navigation = useNavigation();
  const close = () => (
    <Pressable onPress={() => navigation.goBack()} hitSlop={10} accessibilityRole="button">
      <AppText variant="body" color={colors.tint}>{t('common.close')}</AppText>
    </Pressable>
  );
  return (
    <Stack
      screenOptions={{
        headerTransparent: true, title: '', headerBackButtonDisplayMode: 'minimal', headerTintColor: colors.text,
        contentStyle: { backgroundColor: colors.background },
      }}>
      <Stack.Screen name="index" options={{ headerRight: close }} />
      {/* Ouvert directement par le lien du QR code : pas d’écran précédent, donc « Fermer » */}
      <Stack.Screen name="code" options={{ headerRight: close }} />
      <Stack.Screen name="scan" options={{ headerShown: false }} />
      <Stack.Screen name="done" options={{ headerShown: false, gestureEnabled: false }} />
    </Stack>
  );
}
