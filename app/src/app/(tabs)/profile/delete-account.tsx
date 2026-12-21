// Suppression du compte en deux temps : ce qui sera supprimé, puis confirmation tapée.
// Une connexion récente est exigée par le serveur ; sinon on déconnecte pour se reconnecter.
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import FormScreen from '@/components/FormScreen';
import Icon from '@/components/Icon';
import { AppText, Button, Field } from '@/components/ui';
import { signOut } from '@/features/auth/auth';
import { deleteAccount } from '@/features/profile/profile';
import { useI18n } from '@/i18n';
import { colors, radius, space } from '@/theme/tokens';

export default function DeleteAccount() {
  const { t } = useI18n();
  const [step, setStep] = useState<'explain' | 'confirm'>('explain');
  const [word, setWord] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const expected = t('privacy.deleteWord');

  async function submit() {
    if (word.trim().toUpperCase() !== expected.toUpperCase()) return setError(t('deleteAccount.mismatch'));
    setBusy(true);
    const res = await deleteAccount();
    setBusy(false);
    if (res === 'reauth') {
      Alert.alert(t('privacy.reauth'), undefined, [{ text: t('common.continue'), onPress: () => { signOut(); } }]);
    } else if (res === 'error') setError(t('deleteAccount.error'));
    // « ok » : la session est fermée, l'appli revient d'elle-même à l'arrivée
  }

  if (step === 'explain') {
    return (
      <FormScreen title={t('deleteAccount.title')} text={t('deleteAccount.lead')}>
        <View style={styles.card}>
          <View style={styles.row}><Icon name="trash" size={20} color={colors.danger} /><AppText variant="body" style={styles.flex}>{t('deleteAccount.what')}</AppText></View>
          <View style={styles.row}><Icon name="checkCircle" size={20} color={colors.success} /><AppText variant="body" style={styles.flex}>{t('deleteAccount.keep')}</AppText></View>
        </View>
        <Button title={t('deleteAccount.continue')} kind="danger" onPress={() => setStep('confirm')} />
      </FormScreen>
    );
  }
  return (
    <FormScreen title={t('deleteAccount.confirmTitle')} text={t('deleteAccount.confirmText', { word: expected })}>
      <Field label={t('deleteAccount.field')} value={word} onChangeText={(v) => { setWord(v); setError(''); }} error={error}
        placeholder={expected} autoCapitalize="characters" autoCorrect={false} autoFocus returnKeyType="done" onSubmitEditing={submit} />
      <Button title={t('deleteAccount.submit')} kind="danger" loading={busy} disabled={!word.trim()} onPress={submit} />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.md, gap: space.md },
  row: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  flex: { flex: 1 },
});
