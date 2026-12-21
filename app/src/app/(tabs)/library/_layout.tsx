// Pile de l'onglet Bibliothèque : la grille (grand titre maison), l'historique et la fiche d'un
// titre (flèche de retour native par-dessus l'image).
import { Stack } from 'expo-router';

import { colors } from '@/theme/tokens';

export default function LibraryLayout() {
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
