// Mot de passe oublié : envoie un lien qui rouvre l'appli sur le choix du nouveau mot de passe.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import FormScreen from '@/components/FormScreen';
import { Button, Field } from '@/components/ui';
import { useI18n } from '@/i18n';
import { authMessage, sendReset } from '@/features/auth/auth';

export default function Forgot() {
  const { t } = useI18n();
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError(t('auth.errors.email_address_invalid'));
    setBusy(true);
    const { error: e } = await sendReset(email);
    setBusy(false);
    if (e) return setError(authMessage(e));
    router.replace({ pathname: '/check-email', params: { email: email.trim(), kind: 'reset' } });
  }

  return (
    <FormScreen title={t('auth.forgotTitle')} text={t('auth.forgotText')}>
      <Field
        label={t('auth.email')}
        error={error}
        value={email}
        onChangeText={(v) => { setEmail(v); setError(''); }}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        keyboardType="email-address"
        returnKeyType="send"
        onSubmitEditing={submit}
        autoFocus={!email}
      />
      <Button title={t('auth.sendLink')} loading={busy} onPress={submit} />
    </FormScreen>
  );
}
