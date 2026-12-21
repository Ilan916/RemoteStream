// Écran de lancement : prend le relais de l'écran natif (même fond, même logo, même taille),
// puis fait apparaître le nom et disparaît en fondu une fois l'appli prête.
// Sans animation si « Réduire les animations » est activé.
import { Image } from 'expo-image';
import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { AppText } from '@/components/ui';
import { t } from '@/i18n';
import { colors, motion, space } from '@/theme/tokens';

export default function LaunchScreen({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const reduceMotion = useReducedMotion();
  const word = useSharedValue(0);
  const fade = useSharedValue(1);

  useEffect(() => {
    word.value = reduceMotion ? 1 : withDelay(120, withTiming(1, { duration: motion.slow }));
  }, [word, reduceMotion]);

  useEffect(() => {
    if (!ready) return;
    // Un temps de lecture minimal pour éviter un clignotement, puis fondu
    const hold = reduceMotion ? 0 : 350;
    const duration = reduceMotion ? 0 : motion.slow;
    fade.value = withDelay(hold, withTiming(0, { duration }));
    const timer = setTimeout(onDone, hold + duration + 30);
    return () => clearTimeout(timer);
  }, [ready, fade, onDone, reduceMotion]);

  const rootStyle = useAnimatedStyle(() => ({ opacity: fade.value }));
  const wordStyle = useAnimatedStyle(() => ({ opacity: word.value, transform: [{ translateY: (1 - word.value) * 8 }] }));

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.root, rootStyle]} accessibilityLabel="playremo" accessibilityRole="image">
      <Image source={require('@/assets/branding/logo.png')} style={styles.logo} contentFit="contain" />
      <Animated.View style={wordStyle}>
        <AppText variant="title" center>playremo</AppText>
        <AppText variant="subhead" color={colors.textSecondary} center style={{ marginTop: space.xxs }}>{t('launch.tagline')}</AppText>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', gap: space.lg, zIndex: 10 },
  logo: { width: 120, height: 120 },
});
