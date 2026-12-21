// Étoiles de la bibliothèque : affichage compact (sous les affiches) et saisie (fiche du titre).
// Saisie : toucher une étoile = n étoiles, la retoucher = n − ½, encore = pas de note.
// VoiceOver : un seul élément réglable, balayer vers le haut ou le bas change d'une demi-étoile.
import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, View } from 'react-native';

import Icon from '@/components/Icon';
import { starsText, stepRating, tapStar, toStars, type Rating } from '@/features/library/rating';
import { useI18n } from '@/i18n';
import { colors, touch } from '@/theme/tokens';

const ON = colors.brandLight;

/** Étoiles obtenues seulement (comme Letterboxd), rien si pas de note. */
export function StarsDisplay({ rating, size = 11 }: { rating: Rating; size?: number }) {
  const { t, locale } = useI18n();
  if (rating == null) return null;
  const { full, half } = toStars(rating);
  return (
    <View accessible accessibilityLabel={t('library.ratingAria', { stars: starsText(rating, locale) })} style={styles.row}>
      {Array.from({ length: full }, (_, i) => <Icon key={i} name="starFill" size={size} color={ON} />)}
      {half && <Icon name="starHalf" size={size} color={ON} />}
    </View>
  );
}

export function StarsInput({ rating, onChange }: { rating: Rating; onChange: (r: Rating) => void }) {
  const { t, locale } = useI18n();
  const { full, half } = toStars(rating);
  const set = (r: Rating) => {
    Haptics.selectionAsync().catch(() => {});
    onChange(r);
  };
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={t('library.yourRating')}
      accessibilityValue={{ text: rating == null ? t('library.notRated') : t('library.ratingAria', { stars: starsText(rating, locale) }) }}
      accessibilityHint={t('library.rateHint')}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => set(stepRating(rating, e.nativeEvent.actionName === 'increment' ? 1 : -1))}
      style={styles.row}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} onPress={() => set(tapStar(rating, n))} style={styles.hit} importantForAccessibility="no">
          <Icon name={n <= full ? 'starFill' : n === full + 1 && half ? 'starHalf' : 'star'} size={30}
            color={n <= full || (n === full + 1 && half) ? ON : colors.textTertiary} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  hit: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
});
