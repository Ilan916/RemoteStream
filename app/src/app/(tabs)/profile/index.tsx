// Profil : en-tête (photo, nom, chiffres), puis les réglages groupés comme dans Réglages d'iOS.
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import Screen from '@/components/Screen';
import { AppText, ListRow, Section, Skeleton } from '@/components/ui';
import { signOut } from '@/features/auth/auth';
import { useSession } from '@/features/auth/session';
import { useCatalogPrefs } from '@/features/catalog/prefs';
import { useLibrary } from '@/features/library/library';
import Avatar from '@/features/profile/Avatar';
import { countryName } from '@/features/profile/countries';
import { useEntitlement, useProfile, useSettings } from '@/features/profile/profile';
import { LANGUAGES, useI18n } from '@/i18n';
import { colors, radius, space } from '@/theme/tokens';

export default function Profile() {
  const { t, tn, preference, lang } = useI18n();
  const router = useRouter();
  const email = useSession().session?.user.email ?? '';
  const profile = useProfile().data;
  const counts = useLibrary().data?.counts;
  const prefs = useCatalogPrefs().data;
  const settings = useSettings().data;
  const plan = useEntitlement().data;
  const name = profile?.display_name || email.split('@')[0];
  const langName = LANGUAGES.find((l) => l.code === lang)?.name ?? '';
  const skip = settings?.smart_skip;
  const activeSkips = skip ? Object.values(skip.general).filter(Boolean).length : 0;

  return (
    <Screen title={t('profile.title')}>
      <View style={styles.head}>
        <Avatar name={name} url={profile?.avatarUrl} size={88} />
        {profile ? <AppText variant="title" center>{name}</AppText> : <Skeleton width={160} height={24} />}
        <AppText variant="subhead" color={colors.textSecondary} center>{email}</AppText>
        <View style={styles.stats}>
          {[[counts?.movies, t('profile.statMovies')], [counts?.series, t('profile.statSeries')], [counts?.inProgress, t('profile.statProgress')]].map(([n, label]) => (
            <View key={label as string} style={styles.stat} accessible accessibilityLabel={`${n ?? 0} ${label}`}>
              <AppText variant="title">{n ?? '–'}</AppText>
              <AppText variant="footnote" color={colors.textSecondary}>{label}</AppText>
            </View>
          ))}
        </View>
      </View>

      <Section>
        <ListRow icon="pencil" title={t('profile.edit')} chevron onPress={() => router.push('/profile/edit')} />
      </Section>
      <Section>
        <ListRow icon="computer" title={t('devices.title')} subtitle={t('profile.devicesSub')} chevron onPress={() => router.push('/profile/devices')} />
        <ListRow icon="tv" title={t('profile.platforms')} chevron onPress={() => router.push('/profile/platforms')}
          subtitle={prefs ? `${countryName(prefs.region)} · ${prefs.mine.length ? tn('catalog.platformCount', prefs.mine.length) : t('catalog.noneChosen')}` : undefined} />
      </Section>
      <Section title={t('profile.preferences')}>
        <ListRow icon="bolt" title={t('profile.smartSkip')} chevron onPress={() => router.push('/profile/smart-skip')}
          subtitle={skip ? (skip.enabled ? tn('skip.summaryOn', activeSkips) : t('skip.summaryOff')) : undefined} />
        <ListRow icon="globe" title={t('profile.language')} chevron onPress={() => router.push('/profile/language')}
          subtitle={preference === 'system' ? t('language.systemSub', { name: langName }) : langName} />
      </Section>
      <Section>
        <ListRow icon="lock" title={t('profile.privacy')} subtitle={t('privacy.rowSub')} chevron onPress={() => router.push('/profile/privacy')} />
        <ListRow icon="creditcard" title={t('profile.plan')} chevron onPress={() => router.push('/profile/subscription')}
          subtitle={plan ? (plan.status === 'active' ? t(`profile.plans.${plan.plan}`) : t('profile.planInactive')) : undefined} />
        <ListRow icon="help" title={t('profile.help')} chevron onPress={() => router.push('/profile/help')} />
        <ListRow icon="info" title={t('profile.about')} chevron onPress={() => router.push('/profile/about')} />
      </Section>
      <Section>
        <ListRow icon="signOut" title={t('auth.signOut')} destructive onPress={signOut} />
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { alignItems: 'center', gap: space.xxs, marginTop: space.sm, marginBottom: space.sm },
  stats: { flexDirection: 'row', alignSelf: 'stretch', marginTop: space.md, backgroundColor: colors.surface, borderRadius: radius.lg, paddingVertical: space.sm },
  stat: { flex: 1, alignItems: 'center' },
});
