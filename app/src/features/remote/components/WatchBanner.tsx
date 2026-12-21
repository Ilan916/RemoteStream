// Suivi d'un titre lancé depuis la recherche : « Ouverture… », « Fiche ouverte », « Lecture
// démarrée », ou ce qu'il reste à faire sur l'ordinateur. Disparaît seul après quelques secondes,
// sauf « Choisis le bon titre » qui propose les résultats trouvés sur la plateforme.
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import Icon, { type IconName } from '@/components/Icon';
import { AppText, Button } from '@/components/ui';
import { useRemote } from '@/features/remote/remote';
import { useI18n } from '@/i18n';
import { colors, radius, space } from '@/theme/tokens';

const PROBLEM = ['login_required', 'subscription_required', 'purchase_required', 'failed'];
const VISIBLE_MS = 12_000;

export default function WatchBanner() {
  const { t } = useI18n();
  const router = useRouter();
  const { watch } = useRemote();
  // Moment du dernier suivi déjà affiché assez longtemps
  const [expired, setExpired] = useState(0);
  useEffect(() => {
    if (!watch) return;
    const timer = setTimeout(() => setExpired(watch.at), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [watch]);
  if (!watch || (watch.state !== 'choose_result' && expired === watch.at)) return null;

  const problem = PROBLEM.includes(watch.state);
  const icon: IconName = watch.state === 'playing' ? 'play' : problem ? 'warning' : watch.state === 'choose_result' ? 'search' : 'clock';
  return (
    <View style={[styles.banner, problem && styles.problem]} accessibilityLiveRegion="polite">
      <View style={styles.row}>
        <Icon name={icon} size={18} color={problem ? colors.warning : colors.tint} />
        <View style={styles.text}>
          <AppText variant="subhead" style={styles.bold}>{t(`watch.${watch.state}`)}</AppText>
          {!!watch.title && <AppText variant="footnote" color={colors.textSecondary} numberOfLines={1}>{watch.title}</AppText>}
        </View>
      </View>
      {watch.state === 'choose_result' && (
        <Button title={t('player.choose')} kind="secondary" onPress={() => router.push({ pathname: '/player/search', params: { choose: '1' } })} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { gap: space.sm, marginHorizontal: space.md, marginTop: space.sm, padding: space.sm, borderRadius: radius.md, backgroundColor: colors.brandSoft },
  problem: { backgroundColor: 'rgba(255, 159, 10, 0.12)' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  text: { flex: 1, gap: 2 },
  bold: { fontWeight: '600' },
});
