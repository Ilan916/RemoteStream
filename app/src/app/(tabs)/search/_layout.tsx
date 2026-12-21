// Pile de l'onglet Recherche : la recherche (grand titre maison), puis la fiche d'un titre
// avec la flèche de retour native par-dessus l'image.
import { Stack } from 'expo-router';

import { colors } from '@/theme/tokens';

export default function SearchLayout() {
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
