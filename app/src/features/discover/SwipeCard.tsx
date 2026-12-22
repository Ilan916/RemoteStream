// Carte de « Ce soir » : affiche, titre, année, durée, note et plateforme ; un toucher la retourne
// (résumé, casting, réalisation). Glisser à droite = ça me tente, à gauche = pas pour moi,
// vers le haut = déjà vu. Gestes sur le fil d'interface (worklets) ; VoiceOver propose les mêmes
// actions, et des boutons équivalents sont sous la carte (écran « Ce soir »).
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import Icon from '@/components/Icon';
import { AppText } from '@/components/ui';
import type { Title } from '@/features/catalog/catalog';
import PlatformBadge from '@/features/catalog/PlatformBadge';
import type { Card } from '@/features/discover/deck';
import type { Decision } from '@/features/discover/weights';
import { useI18n } from '@/i18n';
import { colors, motion, radius, space } from '@/theme/tokens';

const THRESHOLD = 110;

export default function SwipeCard({ card, details, service, onSwipe, disabled }: {
  card: Card; details: Title | undefined; service: string | null; onSwipe: (d: Decision) => void; disabled?: boolean;
}) {
  const { t, locale } = useI18n();
  const { width, height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const [flipped, setFlipped] = useState(false);
  const x = useSharedValue(0);
  const y = useSharedValue(0);

  const haptic = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  const done = (d: Decision) => { haptic(); onSwipe(d); };

  const pan = Gesture.Pan().enabled(!disabled).activeOffsetX([-12, 12]).activeOffsetY([-12, 12])
    .onUpdate((e) => {
      x.value = e.translationX;
      y.value = e.translationY;
    })
    .onEnd((e) => {
      const right = e.translationX > THRESHOLD || e.velocityX > 900;
      const left = e.translationX < -THRESHOLD || e.velocityX < -900;
      const up = e.translationY < -THRESHOLD && Math.abs(e.translationX) < THRESHOLD;
      const d: Decision | null = up ? 'seen' : right ? 'like' : left ? 'pass' : null;
      if (!d) {
        x.value = withSpring(0);
        y.value = withSpring(0);
        return;
      }
      // La carte s'en va dans la direction du geste, puis l'écran passe à la suivante
      const out = { duration: reduceMotion ? 0 : motion.base };
      if (d === 'seen') y.value = withTiming(-height, out, () => scheduleOnRN(done, d));
      else x.value = withTiming((d === 'like' ? 1 : -1) * width * 1.3, out, () => scheduleOnRN(done, d));
    });

  const moving = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.value },
      { translateY: Math.min(y.value, 0) + Math.max(y.value, 0) * 0.2 },
      { rotate: `${reduceMotion ? 0 : interpolate(x.value, [-width, width], [-12, 12])}deg` },
    ],
  }));
  // Tampons « Ça me tente » / « Pas pour moi » / « Déjà vu » qui apparaissent pendant le geste
  const likeStamp = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [20, THRESHOLD], [0, 1], 'clamp') }));
  const passStamp = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [-THRESHOLD, -20], [1, 0], 'clamp') }));
  const seenStamp = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [-THRESHOLD, -20], [1, 0], 'clamp') }));

  const runtime = details?.runtime ? (details.type === 'tv' ? t('tonight.perEpisode', { n: details.runtime }) : duration(details.runtime)) : null;
  const meta = [card.year, runtime, card.rating ? `★ ${card.rating.toLocaleString(locale)}` : null].filter(Boolean).join(' · ');
  const genres = (details?.genres ?? []).slice(0, 3).join(' · ');

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[styles.card, moving]}
        accessible
        accessibilityLabel={`${card.title}, ${meta}`}
        accessibilityHint={t('tonight.cardHint')}
        accessibilityActions={[
          { name: 'activate', label: t(flipped ? 'tonight.showPoster' : 'tonight.showDetails') },
          { name: 'like', label: t('tonight.like') },
          { name: 'pass', label: t('tonight.pass') },
          { name: 'seen', label: t('tonight.seen') },
        ]}
        onAccessibilityAction={(e) => {
          const n = e.nativeEvent.actionName;
          if (n === 'activate') setFlipped((f) => !f);
          else onSwipe(n as Decision);
        }}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setFlipped((f) => !f)} disabled={disabled}>
          {flipped ? (
            <View style={styles.back}>
              <View style={{ padding: space.md, gap: space.sm }}>
                <AppText variant="title2" numberOfLines={2}>{card.title}</AppText>
                <AppText variant="subhead" color={colors.textSecondary} numberOfLines={2}>{[meta, genres].filter(Boolean).join(' · ')}</AppText>
                <AppText variant="body" numberOfLines={10}>{card.overview || details?.overview || t('tonight.noOverview')}</AppText>
                {!!details?.directors.length && (
                  <AppText variant="subhead" color={colors.textSecondary}>
                    {t(card.type === 'tv' ? 'tonight.createdBy' : 'tonight.directedBy', { names: details.directors.join(', ') })}
                  </AppText>
                )}
                {!!details?.cast.length && (
                  <AppText variant="subhead" color={colors.textSecondary} numberOfLines={3}>
                    {t('tonight.starring', { names: details.cast.slice(0, 5).map((p) => p.name).join(', ') })}
                  </AppText>
                )}
              </View>
            </View>
          ) : (
            <>
              <Image source={card.poster} style={StyleSheet.absoluteFill} contentFit="cover" transition={reduceMotion ? 0 : 200} />
              <View style={styles.info}>
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="title2" numberOfLines={2}>{card.title}</AppText>
                  <AppText variant="subhead" color={colors.textSecondary} numberOfLines={1}>{meta}</AppText>
                </View>
                {service && <PlatformBadge id={service} size={36} />}
              </View>
              <View style={styles.flipHint} pointerEvents="none">
                <Icon name="info" size={18} color={colors.text} />
              </View>
            </>
          )}
        </Pressable>
        <Animated.View pointerEvents="none" style={[styles.stamp, styles.stampLike, likeStamp]}>
          <AppText variant="headline" color={colors.success}>{t('tonight.like')}</AppText>
        </Animated.View>
        <Animated.View pointerEvents="none" style={[styles.stamp, styles.stampPass, passStamp]}>
          <AppText variant="headline" color={colors.danger}>{t('tonight.pass')}</AppText>
        </Animated.View>
        <Animated.View pointerEvents="none" style={[styles.seenRow, seenStamp]}>
          <View style={[styles.stamp, styles.stampSeen]}>
            <AppText variant="headline" color={colors.brandLight}>{t('tonight.seen')}</AppText>
          </View>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

const duration = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}` : `${min} min`);

const styles = StyleSheet.create({
  card: {
    ...StyleSheet.absoluteFill, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.surface2,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line,
  },
  info: {
    position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'flex-end', gap: space.sm,
    padding: space.md, paddingTop: space.lg, backgroundColor: colors.cardScrim,
  },
  flipHint: {
    position: 'absolute', top: space.sm, right: space.sm, width: 32, height: 32, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.scrim,
  },
  back: { flex: 1, backgroundColor: colors.surface2 },
  stamp: {
    position: 'absolute', top: space.lg, paddingHorizontal: space.sm, paddingVertical: space.xxs,
    borderRadius: radius.sm, borderWidth: 2, backgroundColor: colors.scrim,
  },
  stampLike: { left: space.md, borderColor: colors.success, transform: [{ rotate: '-10deg' }] },
  stampPass: { right: space.md, borderColor: colors.danger, transform: [{ rotate: '10deg' }] },
  seenRow: { position: 'absolute', top: '40%', left: 0, right: 0, alignItems: 'center' },
  stampSeen: { position: 'relative', top: 0, borderColor: colors.brandLight },
});
