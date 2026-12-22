// Barre d'onglets dessinée par nos soins (onglets « sans tête » d'expo-router) : Accueil, Recherche,
// Ce soir, Bibliothèque, Profil. « Ce soir », au centre, est un grand bouton rond qui dépasse de la
// barre (moment clé de la marque) ; les autres ont icône + libellé. Le mini-lecteur flotte juste
// au-dessus. Les onglets ne font que naviguer ; les actions sont dans les écrans.
import { TabList, TabSlot, TabTrigger, Tabs, type TabTriggerSlotProps } from 'expo-router/ui';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Icon, { type IconName } from '@/components/Icon';
import MiniPlayer from '@/components/MiniPlayer';
import { AppText } from '@/components/ui';
import { useI18n } from '@/i18n';
import { colors, radius, space } from '@/theme/tokens';

const BAR_HEIGHT = 56;
const CENTER = 62; // diamètre du bouton « Ce soir »

type ButtonProps = TabTriggerSlotProps & { icon: IconName; iconOn: IconName; label: string };

// La référence fournie par TabTrigger n'est pas utilisée (types incompatibles avec Pressable)
function TabButton({ icon, iconOn, label, isFocused, ref: _ref, ...rest }: ButtonProps) {
  const color = isFocused ? colors.tint : colors.textSecondary;
  return (
    <Pressable {...rest} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: !!isFocused }}
      style={({ pressed }) => [styles.tab, pressed && { opacity: 0.6 }]}>
      <Icon name={isFocused ? iconOn : icon} size={24} color={color} />
      <AppText variant="caption" color={color} numberOfLines={1}>{label}</AppText>
    </Pressable>
  );
}

function CenterButton({ label, isFocused, ref: _ref, ...rest }: TabTriggerSlotProps & { label: string }) {
  return (
    <View style={styles.centerSlot}>
      <Pressable {...rest} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: !!isFocused }}
        hitSlop={4} style={({ pressed }) => [styles.centerRing, pressed && { transform: [{ scale: 0.94 }] }]}>
        <View style={[styles.center, isFocused && styles.centerOn]}>
          <Icon name="sparkles" size={28} color={colors.onBrand} />
        </View>
      </Pressable>
    </View>
  );
}

export default function TabsLayout() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  return (
    <Tabs style={styles.root}>
      <TabSlot style={styles.root} />
      <View pointerEvents="box-none" style={[styles.floating, { bottom: insets.bottom + BAR_HEIGHT + CENTER / 2 }]}>
        <View style={styles.floatingCard}><MiniPlayer /></View>
      </View>
      <TabList style={[styles.bar, { height: BAR_HEIGHT + insets.bottom, paddingBottom: insets.bottom }]}>
        <TabTrigger name="(home)" href="/" asChild>
          <TabButton icon="home" iconOn="homeFill" label={t('tabs.home')} />
        </TabTrigger>
        <TabTrigger name="search" href="/search" asChild>
          <TabButton icon="search" iconOn="search" label={t('tabs.search')} />
        </TabTrigger>
        <TabTrigger name="tonight" href="/tonight" asChild>
          <CenterButton label={t('tabs.tonight')} />
        </TabTrigger>
        <TabTrigger name="library" href="/library" asChild>
          <TabButton icon="books" iconOn="booksFill" label={t('tabs.library')} />
        </TabTrigger>
        <TabTrigger name="profile" href="/profile" asChild>
          <TabButton icon="profile" iconOn="profileFill" label={t('tabs.profile')} />
        </TabTrigger>
      </TabList>
    </Tabs>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  bar: {
    flexDirection: 'row', alignItems: 'flex-start', backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg,
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line,
  },
  tab: { flex: 1, height: BAR_HEIGHT, alignItems: 'center', justifyContent: 'center', gap: 2 },
  // Le bouton central déborde au-dessus de la barre ; l'anneau couleur de barre fait la « bosse »
  centerSlot: { flex: 1, height: BAR_HEIGHT, alignItems: 'center' },
  centerRing: {
    marginTop: -CENTER / 2 + space.xs, width: CENTER + 10, height: CENTER + 10, borderRadius: (CENTER + 10) / 2,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface,
  },
  center: {
    width: CENTER, height: CENTER, borderRadius: CENTER / 2, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.brand,
    shadowColor: colors.brandStrong, shadowOpacity: 0.5, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6,
  },
  centerOn: { backgroundColor: colors.brandStrong },
  floating: { position: 'absolute', left: space.sm, right: space.sm },
  floatingCard: {
    minHeight: 56, borderRadius: radius.md, backgroundColor: colors.surface2, overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line,
    shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 8,
  },
});
