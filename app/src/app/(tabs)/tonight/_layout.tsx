// Pile de l'onglet « Ce soir » : le paquet de cartes (sans barre de titre native).
import { Stack } from 'expo-router';

import { colors } from '@/theme/tokens';

export default function TonightLayout() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />;
}
