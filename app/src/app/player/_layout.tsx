// Lecteur plein écran (fenêtre modale, fermée par la flèche du haut) et ses panneaux :
// Audio et sous-titres, Recherche dans la plateforme.
import { Stack } from 'expo-router';

import { colors } from '@/theme/tokens';

export default function PlayerLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Screen name="index" />
      <Stack.Screen
        name="tracks"
        options={{ presentation: 'formSheet', sheetAllowedDetents: [0.6, 1], sheetGrabberVisible: true, contentStyle: { backgroundColor: colors.surface } }}
      />
      <Stack.Screen
        name="search"
        options={{ presentation: 'formSheet', sheetAllowedDetents: [1], sheetGrabberVisible: true, contentStyle: { backgroundColor: colors.surface } }}
      />
    </Stack>
  );
}
