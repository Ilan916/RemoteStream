// Écran défilant avec grand titre (style des applis système), zones sûres respectées et
// espace réservé en bas pour la barre d'onglets et le mini-lecteur. Une bande opaque derrière
// la barre d'état empêche le contenu de passer sous l'heure et la batterie.
import type { ReactNode } from 'react';
import { Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui';
import { colors, space } from '@/theme/tokens';

export default function Screen({ title, right, children, refreshing, onRefresh }: {
  title?: string; right?: ReactNode; children: ReactNode; refreshing?: boolean; onRefresh?: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.root}>
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.tint} /> : undefined}
      // iOS ajoute déjà la zone sûre du haut (contentInsetAdjustmentBehavior) ; Android non
      contentContainerStyle={[styles.content, { paddingTop: (Platform.OS === 'ios' ? 0 : insets.top) + space.xs, paddingBottom: insets.bottom + 140 }]}>
      {title && (
        <View style={styles.header}>
          <AppText variant="largeTitle" accessibilityRole="header" style={{ flex: 1 }}>{title}</AppText>
          {right}
        </View>
      )}
      {children}
    </ScrollView>
    <View pointerEvents="none" style={[styles.statusBand, { height: insets.top }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  statusBand: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: colors.background },
  content: { paddingHorizontal: space.md },
  header: { flexDirection: 'row', alignItems: 'center', marginTop: space.sm, marginBottom: space.xs },
});
