// « Vérifie ta boîte mail » : après une inscription (lien de confirmation) ou une demande de
// nouveau mot de passe. Ouvrir Mail (iOS), renvoyer l'e-mail après un délai, revenir à la connexion.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Icon from '@/components/Icon';
import { AppText, Button } from '@/components/ui';
import { useI18n } from '@/i18n';
import { authMessage, resendConfirm, sendReset } from '@/features/auth/auth';
import { colors, radius, space } from '@/theme/tokens';

const COOLDOWN = 60;

export default function CheckEmail() {
  const { t } = useI18n();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { email = '', kind = 'confirm' } = useLocalSearchParams<{ email?: string; kind?: string }>();
  const [wait, setWait] = useState(COOLDOWN);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function resend() {
    setBusy(true);
    const { error } = await (kind === 'reset' ? sendReset(email) : resendConfirm(email));
    setBusy(false);
    setNote(error ? { text: authMessage(error), error: true } : { text: t('auth.resent') });
    if (!error) setWait(COOLDOWN);
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top + 56, paddingBottom: insets.bottom + space.md }]}>
      <View style={styles.hero}>
        <View style={styles.art}><Icon name="mail" size={48} color={colors.brandLight} /></View>
        <AppText variant="title" center accessibilityRole="header">{t('auth.checkMail')}</AppText>
        <AppText variant="body" color={colors.textSecondary} center>
          {t(kind === 'reset' ? 'auth.sentReset' : 'auth.sentConfirm', { email })}
        </AppText>
      </View>
      <View style={styles.actions}>
        {Platform.OS === 'ios' && (
          <Button title={t('auth.openMail')} icon="mail" onPress={() => Linking.openURL('message://').catch(() => {})} />
        )}
        <Button
          title={wait > 0 ? t('auth.resendIn', { n: wait }) : t('auth.resend')}
          kind="secondary"
          disabled={wait > 0}
          loading={busy}
          onPress={resend}
        />
        {note && (
          <AppText variant="footnote" color={note.error ? colors.danger : colors.textSecondary} center accessibilityLiveRegion="polite">
            {note.text}
          </AppText>
        )}
        <Button title={t('auth.backToSignIn')} kind="plain" onPress={() => router.dismissTo('/email')} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, paddingHorizontal: space.lg },
  hero: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm },
  art: {
    width: 104, height: 104, borderRadius: radius.lg + 8, backgroundColor: colors.brandSoft,
    alignItems: 'center', justifyContent: 'center', marginBottom: space.md,
  },
  actions: { gap: space.sm },
});
