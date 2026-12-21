// Écran de formulaire (connexion, inscription, mot de passe) : titre, texte d'aide, champs,
// action principale en bas du contenu, clavier qui ne masque jamais le champ actif.
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui';
import { colors, space } from '@/theme/tokens';

export default function FormScreen({ title, text, children, footer }: { title: string; text?: string; children: ReactNode; footer?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={[styles.content, { paddingTop: Platform.OS === 'ios' ? space.xs : insets.top + 64, paddingBottom: insets.bottom + space.lg }]}>
        <AppText variant="largeTitle" accessibilityRole="header">{title}</AppText>
        {text && <AppText variant="body" color={colors.textSecondary} style={styles.text}>{text}</AppText>}
        <View style={styles.body}>{children}</View>
        {footer && <View style={styles.footer}>{footer}</View>}
      </ScrollView>
      {/* Bande opaque : le contenu ne passe pas sous la barre d'état */}
      <View pointerEvents="none" style={[styles.statusBand, { height: insets.top }]} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  statusBand: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: colors.background },
  content: { paddingHorizontal: space.lg },
  text: { marginTop: space.xs },
  body: { marginTop: space.lg, gap: space.md },
  footer: { marginTop: space.xl, alignItems: 'center' },
});
