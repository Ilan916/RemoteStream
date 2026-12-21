// Connexion ou création de compte par e-mail, sur un seul écran (lien pour basculer).
// Après une inscription, l'adresse doit être confirmée : on passe à « Vérifie ta boîte mail ».
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type TextInputInstance } from 'react-native';

import FormScreen from '@/components/FormScreen';
import { AppText, Button, Field } from '@/components/ui';
import { useI18n } from '@/i18n';
import { authMessage, signIn, signUp } from '@/features/auth/auth';
import { colors, space, touch } from '@/theme/tokens';

export default function EmailAuth() {
  const { t } = useI18n();
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string }>();
  const [mode, setMode] = useState<'signIn' | 'signUp'>(params.mode === 'signUp' ? 'signUp' : 'signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<TextInputInstance>(null);
  const isSignUp = mode === 'signUp';

  async function submit() {
    setError('');
    setEmailError('');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setEmailError(t('auth.errors.email_address_invalid'));
    if (!password) return setError(t('auth.errors.missing_password'));
    if (isSignUp && password.length < 8) return setError(t('auth.errors.weak_password'));
    setBusy(true);
    const { data, error: e } = await (isSignUp ? signUp(email, password) : signIn(email, password));
    setBusy(false);
    if (e) return setError(authMessage(e));
    // Session ouverte : la navigation bascule d'elle-même vers l'appli
    if (isSignUp && !data.session) router.replace({ pathname: '/check-email', params: { email: email.trim(), kind: 'confirm' } });
  }

  return (
    <FormScreen
      title={isSignUp ? t('auth.signUpTitle') : t('auth.signInTitle')}
      footer={
        <View style={styles.switch}>
          <AppText variant="subhead" color={colors.textSecondary}>{isSignUp ? t('auth.haveAccount') : t('auth.noAccount')}</AppText>
          <Pressable
            onPress={() => { setMode(isSignUp ? 'signIn' : 'signUp'); setError(''); setEmailError(''); }}
            hitSlop={8}
            accessibilityRole="button"
            style={styles.link}>
            <AppText variant="subhead" color={colors.tint} style={styles.bold}>{isSignUp ? t('auth.signIn') : t('auth.signUpTitle')}</AppText>
          </Pressable>
        </View>
      }>
      <Field
        label={t('auth.email')}
        error={emailError}
        value={email}
        onChangeText={(v) => { setEmail(v); setEmailError(''); }}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType={isSignUp ? 'username' : 'emailAddress'}
        keyboardType="email-address"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        submitBehavior="submit"
        autoFocus
      />
      <Field
        ref={passwordRef}
        label={t('auth.password')}
        hint={isSignUp ? t('auth.passwordRule') : undefined}
        error={error}
        value={password}
        onChangeText={(v) => { setPassword(v); setError(''); }}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete={isSignUp ? 'new-password' : 'current-password'}
        textContentType={isSignUp ? 'newPassword' : 'password'}
        secureToggle={{ show: t('auth.showPassword'), hide: t('auth.hidePassword') }}
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <Button title={isSignUp ? t('auth.signUp') : t('auth.signIn')} loading={busy} onPress={submit} />
      {!isSignUp && (
        <Pressable
          onPress={() => router.push({ pathname: '/forgot', params: { email: email.trim() } })}
          hitSlop={8}
          accessibilityRole="button"
          style={[styles.link, styles.center]}>
          <AppText variant="subhead" color={colors.tint}>{t('auth.forgot')}</AppText>
        </Pressable>
      )}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  switch: { flexDirection: 'row', alignItems: 'center', gap: space.xxs, flexWrap: 'wrap', justifyContent: 'center' },
  link: { minHeight: touch.min, justifyContent: 'center' },
  center: { alignSelf: 'center' },
  bold: { fontWeight: '600' },
});
