// « Associe ton ordinateur » : les trois étapes, puis scanner le QR code ou saisir le code.
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import FormScreen from '@/components/FormScreen';
import { AppText, Button } from '@/components/ui';
import { useI18n } from '@/i18n';
import { colors, radius, space } from '@/theme/tokens';

export default function PairIntro() {
  const { t } = useI18n();
  const router = useRouter();
  const steps = [t('pair.step1'), t('pair.step2'), t('pair.step3')];
  return (
    <FormScreen title={t('pair.title')} text={t('pair.intro')}>
      <View style={styles.card}>
        {steps.map((text, i) => (
          <View key={text} style={styles.step}>
            <View style={styles.num}><AppText variant="subhead" color={colors.brandLight} style={styles.bold}>{i + 1}</AppText></View>
            <AppText variant="body" style={styles.stepText}>{text}</AppText>
          </View>
        ))}
      </View>
      <Button title={t('pair.scan')} icon="qrcode" onPress={() => router.push('/pair/scan')} />
      <Button title={t('pair.enterCode')} kind="secondary" icon="keyboard" onPress={() => router.push('/pair/code')} />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.md, gap: space.md },
  step: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  num: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  stepText: { flex: 1 },
  bold: { fontWeight: '700' },
});
