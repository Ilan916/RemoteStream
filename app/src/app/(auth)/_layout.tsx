// Parcours sans compte : présentation (1re fois), arrivée, e-mail, mot de passe oublié,
// « Vérifie ta boîte mail ». En-tête natif transparent avec simple flèche de retour.
import { Stack } from 'expo-router';

import { colors } from '@/theme/tokens';

export default function AuthLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: true, headerTransparent: true, title: '', headerBackButtonDisplayMode: 'minimal',
        headerTintColor: colors.text, contentStyle: { backgroundColor: colors.background },
      }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="onboarding" options={{ headerShown: false, animation: 'fade' }} />
    </Stack>
  );
}
