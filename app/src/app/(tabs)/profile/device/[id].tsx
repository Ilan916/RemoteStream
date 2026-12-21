// Détail d'un appareil : renommer, définir comme téléphone principal, supprimer (avec confirmation).
// Ce téléphone ne se supprime pas lui-même (il serait réenregistré aussitôt) : déconnexion à la place.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import FormScreen from '@/components/FormScreen';
import { AppText, Button, Field } from '@/components/ui';
import { useI18n } from '@/i18n';
import { useRemote } from '@/features/remote/remote';
import { getControllerId, renameDevice, revokeDevice, setPrimary, useDevices } from '@/features/devices/devices';
import { colors } from '@/theme/tokens';

export default function DeviceDetail() {
  const { t } = useI18n();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { devices, primary, loading } = useDevices();
  const { refresh } = useRemote();
  const device = devices.find((d) => d.id === id);
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'save' | 'primary' | 'remove' | null>(null);

  if (loading || !device) return <FormScreen title={loading ? t('common.loading') : t('errors.generic')}>{null}</FormScreen>;
  const value = name ?? device.name;
  const mine = device.id === getControllerId();

  async function save() {
    if (!value.trim()) return;
    setBusy('save');
    const { error: e } = await renameDevice(device!.id, value);
    setBusy(null);
    if (e) return setError(t('errors.genericText'));
    router.back();
  }
  async function makePrimary() {
    setBusy('primary');
    const { error: e } = await setPrimary(device!.id);
    setBusy(null);
    if (e) return setError(t('errors.genericText'));
    router.back();
  }
  function remove() {
    Alert.alert(t('devices.remove'), t('devices.removeConfirm', { name: device!.name }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('devices.remove'), style: 'destructive', onPress: async () => {
          setBusy('remove');
          const { error: e } = await revokeDevice(device!.id);
          setBusy(null);
          if (e) return setError(t('errors.genericText'));
          refresh();
          router.back();
        },
      },
    ]);
  }

  return (
    <FormScreen title={device.name} text={t(`devices.kinds.${device.kind}`)}>
      <Field
        label={t('devices.name')}
        error={error}
        value={value}
        onChangeText={(v) => { setName(v); setError(''); }}
        maxLength={40}
        returnKeyType="done"
        onSubmitEditing={save}
      />
      <Button title={t('devices.save')} loading={busy === 'save'} disabled={!value.trim() || value === device.name} onPress={save} />
      {device.role === 'controller' && device.id !== primary && (
        <Button title={t('devices.makePrimary')} kind="secondary" icon="star" loading={busy === 'primary'} onPress={makePrimary} />
      )}
      {!mine && (
        <>
          <Button title={t('devices.remove')} kind="danger" icon="trash" loading={busy === 'remove'} onPress={remove} />
          <AppText variant="footnote" color={colors.textSecondary}>{t('devices.removeHint')}</AppText>
        </>
      )}
    </FormScreen>
  );
}
