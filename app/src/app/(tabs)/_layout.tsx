// Cinq onglets natifs (Accueil, Recherche, Ce soir, Bibliothèque, Profil) et le mini-lecteur toujours
// visible au-dessus de la barre. « Ce soir », au centre, est mis en avant par un bouton rond surélevé
// posé sur son onglet (même destination ; VoiceOver lit l'onglet natif). Les onglets ne font que naviguer.
import { useRouter } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Icon from '@/components/Icon';
import MiniPlayer from '@/components/MiniPlayer';
import { useI18n } from '@/i18n';
import { colors, radius, space } from '@/theme/tokens';

function Accessory() {
  const placement = NativeTabs.BottomAccessory.usePlacement();
  return <MiniPlayer inline={placement === 'inline'} />;
}

// L'élément natif au-dessus de la barre d'onglets n'existe qu'à partir d'iOS 26 ; ailleurs
// (iOS plus ancien, Android), le mini-lecteur est posé au-dessus de la barre par nos soins.
const NATIVE_ACCESSORY = Platform.OS === 'ios' && parseInt(String(Platform.Version), 10) >= 26;
const TAB_BAR_HEIGHT = Platform.OS === 'ios' ? 49 : 80;
const RAISED = 58; // diamètre du bouton « Ce soir »

function FloatingMiniPlayer() {
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={[styles.floating, { bottom: insets.bottom + TAB_BAR_HEIGHT + space.xs }]}>
      <View style={styles.floatingCard}><MiniPlayer /></View>
    </View>
  );
}

function RaisedTonight() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={[styles.raisedRow, { bottom: insets.bottom + TAB_BAR_HEIGHT - RAISED + space.xxs }]}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Pressable onPress={() => router.navigate('/tonight')} style={({ pressed }) => [styles.raised, pressed && { transform: [{ scale: 0.94 }] }]}>
        <Icon name="sparkles" size={26} color={colors.onBrand} />
      </Pressable>
    </View>
  );
}

export default function TabsLayout() {
  const { t } = useI18n();
  return (
    <>
    <NativeTabs tintColor={colors.tint} backgroundColor={colors.surface} labelStyle={{ color: colors.textSecondary }} disableTransparentOnScrollEdge>
      {NATIVE_ACCESSORY && (
        <NativeTabs.BottomAccessory>
          <Accessory />
        </NativeTabs.BottomAccessory>
      )}
      <NativeTabs.Trigger name="(home)">
        <NativeTabs.Trigger.Label>{t('tabs.home')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="search">
        <NativeTabs.Trigger.Label>{t('tabs.search')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="magnifyingglass" md="search" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="tonight">
        <NativeTabs.Trigger.Label>{t('tabs.tonight')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="sparkles" md="auto_awesome" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="library">
        <NativeTabs.Trigger.Label>{t('tabs.library')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'books.vertical', selected: 'books.vertical.fill' }} md="video_library" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Label>{t('tabs.profile')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} md="account_circle" />
      </NativeTabs.Trigger>
    </NativeTabs>
    {!NATIVE_ACCESSORY && <FloatingMiniPlayer />}
    <RaisedTonight />
    </>
  );
}

const styles = StyleSheet.create({
  raisedRow: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  raised: {
    width: RAISED, height: RAISED, borderRadius: RAISED / 2, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.brand, borderWidth: 3, borderColor: colors.background,
    shadowColor: colors.brandStrong, shadowOpacity: 0.55, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 8,
  },
  floating: { position: 'absolute', left: space.sm, right: space.sm },
  floatingCard: {
    minHeight: 56, borderRadius: radius.md, backgroundColor: colors.surface2, overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line,
    shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 8,
  },
});
