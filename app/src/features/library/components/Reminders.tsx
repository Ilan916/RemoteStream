// Section « À ne pas manquer » de l'Accueil : trois rappels au plus (titre À voir arrivé sur une de
// mes plateformes, nouvelle saison d'une série vue). Toucher ouvre la fiche ; ✕ masque le rappel.
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import Icon from '@/components/Icon';
import { AppText } from '@/components/ui';
import { serviceName } from '@/features/catalog/services';
import { useReminders } from '@/features/library/useReminders';
import { useI18n } from '@/i18n';
import { colors, radius, space, touch } from '@/theme/tokens';

export default function Reminders() {
  const { t } = useI18n();
  const router = useRouter();
  const { reminders, dismiss } = useReminders();
  if (!reminders.length) return null;
  return (
    <View style={styles.block}>
      <AppText variant="headline" accessibilityRole="header">{t('library.reminders.title')}</AppText>
      {reminders.map((r) => {
        const what = r.kind === 'available' ? t('library.reminders.available', { service: serviceName(r.service) })
          : t('library.reminders.season', { season: r.season ?? '' });
        return (
          <View key={r.key} style={styles.row}>
            <Pressable onPress={() => router.push({ pathname: '/title/[type]/[id]', params: { type: r.type, id: String(r.id), title: r.title } })}
              accessibilityRole="button" accessibilityLabel={`${r.title}, ${what}`}
              style={({ pressed }) => [styles.main, pressed && { opacity: 0.7 }]}>
              <View style={styles.poster}>
                {r.poster ? <Image source={{ uri: r.poster }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
                  : <Icon name="film" size={16} color={colors.textTertiary} />}
              </View>
              <View style={styles.text}>
                <AppText variant="body" numberOfLines={1} style={styles.bold}>{r.title}</AppText>
                <AppText variant="footnote" color={colors.brandLight}>{what}</AppText>
              </View>
            </Pressable>
            <Pressable onPress={() => dismiss(r.key)} accessibilityRole="button" accessibilityLabel={t('library.reminders.dismiss')} style={styles.close}>
              <Icon name="close" size={14} color={colors.textTertiary} />
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: space.sm, marginTop: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.md, backgroundColor: colors.surface, paddingLeft: space.xs },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.xs },
  poster: { width: 40, aspectRatio: 2 / 3, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  bold: { fontWeight: '600' },
  close: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
});
