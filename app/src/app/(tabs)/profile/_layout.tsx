// Pile de l'onglet Profil : grand titre maison sur l'accueil du profil, flèche de retour native ailleurs.
import { Stack } from 'expo-router';

import { colors } from '@/theme/tokens';

export default function ProfileLayout() {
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
