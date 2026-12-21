// Nouveau mot de passe, ouvert par le lien « mot de passe oublié » (session de récupération).
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';

import FormScreen from '@/components/FormScreen';
import { Button, Field } from '@/components/ui';
import { useI18n } from '@/i18n';
import { authMessage } from '@/lib/auth';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export default function ResetPassword() {
  const { t } = useI18n();
  const router = useRouter();
  const { session } = useSession();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!session) return <Redirect href="/" />;

  async function save() {
    setError('');
    if (password.length < 8) return setError(t('auth.errors.weak_password'));
    setBusy(true);
    const { error: e } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (e) return setError(authMessage(e));
    router.replace('/');
  }

  return (
    <FormScreen title={t('auth.newPasswordTitle')} text={t('auth.newPasswordText')}>
      <Field
        label={t('auth.newPassword')}
        hint={t('auth.passwordRule')}
        error={error}
        value={password}
        onChangeText={(v) => { setPassword(v); setError(''); }}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="new-password"
        textContentType="newPassword"
        secureToggle={{ show: t('auth.showPassword'), hide: t('auth.hidePassword') }}
        returnKeyType="done"
        onSubmitEditing={save}
        autoFocus
      />
      <Button title={t('auth.savePassword')} loading={busy} onPress={save} />
    </FormScreen>
  );
}
