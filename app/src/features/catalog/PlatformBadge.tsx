// Pastille d'une plateforme : son logo sur son fond (comme dans la PWA), sinon un carré à sa
// couleur avec son initiale. Le nom est lu par VoiceOver.
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui';
import { LOGOS } from '@/features/catalog/logos';
import { SERVICES } from '@/features/catalog/services';
import { colors } from '@/theme/tokens';

// Lettre sombre sur les couleurs claires (Canal+, Apple TV…), blanche sinon
function inkFor(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return '#FFFFFF';
  const n = parseInt(m[1], 16);
  const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.6 ? '#0B0A12' : '#FFFFFF';
}

export default function PlatformBadge({ id, size = 22 }: { id: string; size?: number }) {
  const svc = SERVICES[id];
  const logo = svc?.logo ? LOGOS[svc.logo] : undefined;
  // Fond : premier ton du dégradé de la PWA (les dégradés CSS n'existent pas en natif)
  const bg = (logo && /#[0-9a-f]{3,6}\b/i.exec(svc?.bg ?? '')?.[0]) || svc?.color || colors.surface3;
  const box = { width: size, height: size, borderRadius: size * 0.27, backgroundColor: bg };
  if (logo) {
    const w = svc?.kind === 'word' ? size * 0.72 : size * 0.52;
    return (
      <View accessible accessibilityLabel={svc?.name ?? id} style={[styles.badge, box]}>
        <Image source={logo} style={{ width: w, height: svc?.kind === 'word' ? size * 0.5 : w }} contentFit="contain"
          tintColor={svc?.white ? '#FFFFFF' : undefined} accessibilityIgnoresInvertColors />
      </View>
    );
  }
  return (
    <View accessible accessibilityLabel={svc?.name ?? id} style={[styles.badge, box]}>
      <AppText variant="caption" color={inkFor(bg)} style={{ fontSize: size * 0.5, lineHeight: size * 0.62, fontWeight: '700' }}>
        {(svc?.name ?? id).charAt(0)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignItems: 'center', justifyContent: 'center' },
});
