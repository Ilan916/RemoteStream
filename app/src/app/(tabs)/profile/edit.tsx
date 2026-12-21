// Modifier le profil : photo (photothèque ou appareil photo, recadrée en carré), nom affiché,
// adresse e-mail (lecture seule) et genres préférés.
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActionSheetIOS, Alert, Platform, Pressable, StyleSheet, View } from 'react-native';

import FormScreen from '@/components/FormScreen';
import { AppText, Button, Field } from '@/components/ui';
import { useSession } from '@/features/auth/session';
import Avatar from '@/features/profile/Avatar';
import { useProfile, useProfileActions } from '@/features/profile/profile';
import { useI18n } from '@/i18n';
import { colors, space, touch } from '@/theme/tokens';

// Genres TMDB proposés (mêmes que la PWA)
const GENRES = [28, 12, 16, 35, 80, 99, 18, 10751, 14, 36, 27, 10402, 9648, 10749, 878, 53, 10752, 37];

export default function EditProfile() {
  const { t } = useI18n();
  const router = useRouter();
  const email = useSession().session?.user.email ?? '';
  const profile = useProfile().data;
  const { update, setPhoto, removePhoto } = useProfileActions();
  const [name, setName] = useState<string | null>(null);
  const [genres, setGenres] = useState<number[] | null>(null);
  const [error, setError] = useState('');

  const value = name ?? profile?.display_name ?? email.split('@')[0];
  const picked = genres ?? profile?.favorite_genres ?? [];

  async function pick(from: 'camera' | 'library') {
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.9 };
    if (from === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return;
    }
    const res = from === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled || !res.assets[0]) return;
    setPhoto.mutate(res.assets[0].uri, { onError: () => Alert.alert(t('profile.photoError')) });
  }

  function photoMenu() {
    const options = [t('profile.choosePhoto'), t('profile.takePhoto'), ...(profile?.avatar_path ? [t('profile.removePhoto')] : []), t('common.cancel')];
    const act = (i: number) => {
      if (i === 0) pick('library');
      else if (i === 1) pick('camera');
      else if (i === 2 && profile?.avatar_path) removePhoto.mutate(profile.avatar_path);
    };
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions({
        options, cancelButtonIndex: options.length - 1, destructiveButtonIndex: profile?.avatar_path ? 2 : undefined, userInterfaceStyle: 'dark',
      }, act);
    } else {
      Alert.alert(t('profile.changePhoto'), undefined, options.slice(0, -1).map((text, i) => ({ text, onPress: () => act(i) })).concat({ text: t('common.cancel'), onPress: () => {} }));
    }
  }

  function save() {
    if (!value.trim()) return setError(t('profile.nameRequired'));
    update.mutate({ display_name: value.trim().slice(0, 40), favorite_genres: picked }, {
      onSuccess: () => router.back(),
      onError: () => setError(t('profile.saveError')),
    });
  }

  return (
    <FormScreen title={t('profile.edit')}>
      <Pressable onPress={photoMenu} accessibilityRole="button" accessibilityLabel={t('profile.changePhoto')} style={styles.photo}>
        <Avatar name={value} url={profile?.avatarUrl} size={96} />
        <AppText variant="subhead" color={colors.tint}>{setPhoto.isPending ? t('common.loading') : t('profile.changePhoto')}</AppText>
      </Pressable>
      <Field label={t('profile.name')} value={value} onChangeText={(v) => { setName(v); setError(''); }} error={error}
        maxLength={40} autoCapitalize="words" textContentType="nickname" returnKeyType="done" />
      <View style={styles.readonly}>
        <AppText variant="subhead" color={colors.textSecondary}>{t('profile.email')}</AppText>
        <AppText variant="body">{email}</AppText>
      </View>
      <View style={styles.genres}>
        <AppText variant="subhead" color={colors.textSecondary}>{t('profile.genres')}</AppText>
        <View style={styles.chips}>
          {GENRES.map((id) => {
            const on = picked.includes(id);
            return (
              <Pressable key={id} onPress={() => setGenres(on ? picked.filter((g) => g !== id) : [...picked, id])}
                accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={[styles.chip, on && styles.chipOn]}>
                <AppText variant="footnote" color={on ? colors.onBrand : colors.textSecondary} style={styles.bold}>{t(`profile.genreNames.${id}`)}</AppText>
              </Pressable>
            );
          })}
        </View>
        <AppText variant="footnote" color={colors.textTertiary}>{t('profile.genresHint')}</AppText>
      </View>
      <Button title={t('profile.save')} loading={update.isPending} onPress={save} />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  photo: { alignItems: 'center', gap: space.xs, minHeight: touch.min },
  readonly: { gap: space.xxs },
  genres: { gap: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  chip: { minHeight: 36, paddingHorizontal: space.sm, borderRadius: 18, backgroundColor: colors.surface2, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.brand },
  bold: { fontWeight: '600' },
});
