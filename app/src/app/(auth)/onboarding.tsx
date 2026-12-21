// Présentation au premier lancement : trois pages qu'on fait défiler ou qu'on passe.
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type NativeScrollEvent, type ScrollViewInstance, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Icon, { type IconName } from '@/components/Icon';
import { AppText, Button } from '@/components/ui';
import { useI18n } from '@/i18n';
import { markOnboarded } from '@/features/auth/auth';
import { colors, radius, space, touch } from '@/theme/tokens';

const PAGES: { icon: IconName; key: 'p1' | 'p2' | 'p3' }[] = [
  { icon: 'remote', key: 'p1' },
  { icon: 'history', key: 'p2' },
  { icon: 'qrcode', key: 'p3' },
];

export default function Onboarding() {
  const { t } = useI18n();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const scroller = useRef<ScrollViewInstance>(null);
  const [page, setPage] = useState(0);
  const last = page === PAGES.length - 1;

  function finish() {
    markOnboarded();
    router.replace('/');
  }
  function next() {
    if (last) return finish();
    scroller.current?.scrollTo({ x: (page + 1) * width, animated: true });
    setPage(page + 1);
  }
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => setPage(Math.round(e.nativeEvent.contentOffset.x / width));

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom + space.md }]}>
      <View style={styles.top}>
        {!last && (
          <Pressable onPress={finish} hitSlop={8} accessibilityRole="button" style={styles.skip}>
            <AppText variant="headline" color={colors.textSecondary}>{t('onboarding.skip')}</AppText>
          </Pressable>
        )}
      </View>
      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScroll}
        style={styles.pages}>
        {PAGES.map((p) => (
          <View key={p.key} style={[styles.page, { width }]}>
            <View style={styles.art}>
              <Icon name={p.icon} size={64} color={colors.brandLight} />
            </View>
            <AppText variant="title" center accessibilityRole="header">{t(`onboarding.${p.key}Title`)}</AppText>
            <AppText variant="body" color={colors.textSecondary} center>{t(`onboarding.${p.key}Text`)}</AppText>
          </View>
        ))}
      </ScrollView>
      <View
        style={styles.dots}
        accessible
        accessibilityLabel={t('onboarding.page', { n: page + 1, total: PAGES.length })}>
        {PAGES.map((p, i) => <View key={p.key} style={[styles.dot, i === page && styles.dotOn]} />)}
      </View>
      <View style={styles.actions}>
        <Button title={last ? t('onboarding.start') : t('onboarding.next')} onPress={next} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  top: { height: touch.min, alignItems: 'flex-end', paddingHorizontal: space.md },
  skip: { minHeight: touch.min, justifyContent: 'center', paddingHorizontal: space.xs },
  pages: { flex: 1 },
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl, gap: space.sm },
  art: {
    width: 148, height: 148, borderRadius: radius.lg + 18, backgroundColor: colors.brandSoft,
    alignItems: 'center', justifyContent: 'center', marginBottom: space.lg,
  },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: space.xs, paddingVertical: space.md },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.surface3 },
  dotOn: { width: 22, backgroundColor: colors.tint },
  actions: { paddingHorizontal: space.lg },
});
