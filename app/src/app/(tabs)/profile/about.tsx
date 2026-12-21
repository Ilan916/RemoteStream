// À propos : version, logo, crédit TMDB (obligatoire), données personnelles, logiciels libres.
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import Screen from '@/components/Screen';
import { AppText, ListRow, Section } from '@/components/ui';
import { useI18n } from '@/i18n';
import { colors, space } from '@/theme/tokens';

export default function About() {
  const { t } = useI18n();
  return (
    <Screen title={t('about.title')}>
      <View style={styles.head}>
        <Image source={require('@/assets/branding/logo.png')} style={styles.logo} contentFit="contain" accessibilityIgnoresInvertColors />
        <AppText variant="title">playremo</AppText>
        <AppText variant="subhead" color={colors.textSecondary}>{t('launch.tagline')}</AppText>
      </View>
      <Section>
        <ListRow icon="info" title={t('about.version')} right={<AppText variant="body" color={colors.textSecondary}>{Constants.expoConfig?.version ?? '1.0.0'}</AppText>} />
      </Section>
      <Section footer={t('about.tmdb')}><ListRow icon="film" title="TMDB" /></Section>
      <Section footer={t('about.data')}><ListRow icon="lock" title={t('profile.privacy')} /></Section>
      <Section footer={t('about.licencesText')}><ListRow icon="grid" title={t('about.licences')} /></Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { alignItems: 'center', gap: space.xxs, marginVertical: space.md },
  logo: { width: 72, height: 72, marginBottom: space.xs },
});
