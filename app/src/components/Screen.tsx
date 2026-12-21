// Écran défilant avec grand titre (style des applis système), zones sûres respectées et
// espace réservé en bas pour la barre d'onglets et le mini-lecteur.
import type { ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui';
import { space } from '@/theme/tokens';

export default function Screen({ title, right, children }: { title?: string; right?: ReactNode; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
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
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.md },
  header: { flexDirection: 'row', alignItems: 'center', marginTop: space.sm, marginBottom: space.xs },
});
