// Racine : thème sombre, session, traductions, écran de lancement, et deux espaces protégés :
// (auth) sans compte, (tabs) avec compte (compte obligatoire dans l'appli).
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import LaunchScreen from '@/components/LaunchScreen';
import { initI18n } from '@/i18n';
import { SessionProvider, useSession } from '@/lib/session';
import { colors } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync().catch(() => {});

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, primary: colors.tint, background: colors.background, card: colors.surface, text: colors.text, border: colors.line },
};

function RootNavigator() {
  const { session, ready } = useSession();
  const [i18nReady, setI18nReady] = useState(false);
  const [launchDone, setLaunchDone] = useState(false);

  useEffect(() => {
    initI18n().finally(() => setI18nReady(true));
  }, []);
  // L'écran natif laisse la place à l'écran de lancement animé (identique au départ)
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);
  const onLaunchDone = useCallback(() => setLaunchDone(true), []);
  const appReady = ready && i18nReady;

  return (
    <>
      {appReady && (
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
          <Stack.Protected guard={!!session}>
            <Stack.Screen name="(tabs)" />
          </Stack.Protected>
          <Stack.Protected guard={!session}>
            <Stack.Screen name="(auth)" />
          </Stack.Protected>
        </Stack>
      )}
      {!launchDone && <LaunchScreen ready={appReady} onDone={onLaunchDone} />}
    </>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background }}>
      <ThemeProvider value={theme}>
        <SessionProvider>
          <StatusBar style="light" />
          <RootNavigator />
        </SessionProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
