// Photo de profil ronde, ou initiales sur fond de marque si aucune photo.
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui';
import { initials } from '@/features/profile/profile';
import { colors } from '@/theme/tokens';

export default function Avatar({ name, url, size = 72 }: { name: string; url?: string | null; size?: number }) {
  return (
    <View style={[styles.circle, { width: size, height: size, borderRadius: size / 2 }]} accessibilityIgnoresInvertColors>
      {url ? <Image source={{ uri: url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
        : <AppText variant="title" color={colors.brandLight} style={{ fontSize: size * 0.36 }}>{initials(name)}</AppText>}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { overflow: 'hidden', backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
});
