// Retour dans l'appli depuis un lien e-mail (confirmation, nouveau mot de passe) ou depuis
// Google : échange le code contre une session, puis ouvre l'appli ou le choix du mot de passe.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AppText, Button, EmptyState } from '@/components/ui';
import { useI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { colors, space } from '@/theme/tokens';

export default function AuthCallback() {
  const { t } = useI18n();
  const router = useRouter();
  const { code, next } = useLocalSearchParams<{ code?: string; next?: string }>();
  const [failed, setFailed] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const { error } = code ? await supabase.auth.exchangeCodeForSession(code) : { error: new Error('no_code') };
      // Sur Android, Google peut aussi rouvrir ce lien après l'échange déjà fait : session présente, on continue
      const { data } = await supabase.auth.getSession();
      if (error && !data.session) return setFailed(true);
      router.replace(next === 'reset' ? '/reset-password' : '/');
    })();
  }, [code, next, router]);

  return (
    <View style={styles.root}>
      {failed ? (
        <EmptyState
          icon="warning"
          title={t('auth.linkInvalid')}
          text={t('auth.linkInvalidText')}
          action={<Button title={t('auth.backToSignIn')} onPress={() => router.replace('/')} />}
        />
      ) : (
        <View style={styles.wait} accessibilityLiveRegion="polite">
          <ActivityIndicator color={colors.tint} />
          <AppText variant="subhead" color={colors.textSecondary}>{t('auth.signingIn')}</AppText>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, justifyContent: 'center', paddingHorizontal: space.lg },
  wait: { alignItems: 'center', gap: space.sm },
});
