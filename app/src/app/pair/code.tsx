// Saisie du code d'appairage affiché par l'extension (XXXX-XXXX, valable 10 minutes).
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import FormScreen from '@/components/FormScreen';
import { Button, Field } from '@/components/ui';
import { useI18n } from '@/i18n';
import { formatCode, normCode } from '@/features/devices/code';
import { claimCode } from '@/features/devices/devices';

export default function PairCode() {
  const { t } = useI18n();
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string }>();
  const [code, setCode] = useState(formatCode(params.code ?? ''));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (normCode(code).length !== 8) return setError(t('devices.errors.invalid_code'));
    setBusy(true);
    const res = await claimCode(code);
    setBusy(false);
    if (res.error || !res.device) return setError(res.error ?? '');
    router.replace({ pathname: '/pair/done', params: { name: res.device.name } });
  }

  return (
    <FormScreen title={t('pair.codeTitle')} text={t('pair.codeText')}>
      <Field
        label={t('devices.codeLabel')}
        error={error}
        value={code}
        onChangeText={(v) => { setCode(formatCode(v)); setError(''); }}
        placeholder="ABCD-1234"
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={9}
        returnKeyType="go"
        onSubmitEditing={submit}
        autoFocus
        style={{ fontSize: 22, letterSpacing: 3, fontWeight: '600' }}
      />
      <Button title={t('devices.pair')} loading={busy} disabled={normCode(code).length !== 8} onPress={submit} />
    </FormScreen>
  );
}
