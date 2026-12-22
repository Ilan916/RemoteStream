// Racine : thème sombre, session, traductions, écran de lancement, et deux espaces protégés :
// (auth) sans compte, (tabs) avec compte (compte obligatoire dans l'appli), plus le retour
// des liens de connexion et le choix d'un nouveau mot de passe, accessibles dans les deux cas.
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import LaunchScreen from '@/components/LaunchScreen';
import { I18nProvider, initI18n } from '@/i18n';
import { loadOnboarded } from '@/features/auth/auth';
import { RemoteProvider } from '@/features/remote/remote';
import { QueryProvider } from '@/lib/query';
import { SessionProvider, useSession } from '@/features/auth/session';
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
    Promise.all([initI18n(), loadOnboarded()]).finally(() => setI18nReady(true));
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
            <Stack.Screen name="pair" options={{ presentation: 'modal' }} />
            <Stack.Screen name="platforms" options={{ presentation: 'formSheet', sheetAllowedDetents: [0.6, 1], sheetGrabberVisible: true, contentStyle: { backgroundColor: colors.surface } }} />
            <Stack.Screen name="relink" options={{ presentation: 'formSheet', sheetAllowedDetents: [1], sheetGrabberVisible: true, contentStyle: { backgroundColor: colors.surface } }} />
            {/* Plein écran sans geste de fermeture : le pavé a besoin des glissés verticaux ; la flèche du haut ferme */}
            <Stack.Screen name="player" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
          </Stack.Protected>
          <Stack.Protected guard={!session}>
            <Stack.Screen name="(auth)" />
          </Stack.Protected>
          {/* Retours des liens e-mail et de Google, et choix du nouveau mot de passe : avec ou sans session */}
          <Stack.Screen name="auth/callback" options={{ animation: 'fade' }} />
          <Stack.Screen name="reset-password" options={{ gestureEnabled: false }} />
        </Stack>
      )}
      {!launchDone && <LaunchScreen ready={appReady} onDone={onLaunchDone} />}
    </>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background }}>
      <I18nProvider>
      <ThemeProvider value={theme}>
        <SessionProvider>
          <QueryProvider>
            <RemoteProvider>
              <StatusBar style="light" />
              <RootNavigator />
            </RemoteProvider>
          </QueryProvider>
        </SessionProvider>
      </ThemeProvider>
      </I18nProvider>
    </GestureHandlerRootView>
  );
}
