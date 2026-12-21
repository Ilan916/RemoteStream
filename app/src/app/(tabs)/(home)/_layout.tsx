// Pile de l'onglet Accueil : grand titre maison sur l'Accueil, flèche de retour native sur l'historique.
import { Stack } from 'expo-router';

import { colors } from '@/theme/tokens';

export default function HomeLayout() {
  return (
    <Stack
      screenOptions={{
        headerTransparent: true, title: '', headerBackButtonDisplayMode: 'minimal', headerTintColor: colors.text,
        contentStyle: { backgroundColor: colors.background },
      }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
    </Stack>
  );
}
