// Profil et réglages du compte (mêmes données que la PWA) :
// - profiles : nom, photo (dossier privé « avatars »), genres, langue, pays, plateformes ;
// - user_settings : smart_skip, track_history, app (appliqués par l'extension d'elle-même) ;
// - entitlements : formule, téléphone principal ; suppression du compte (fonction delete-account).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { useSession } from '@/features/auth/session';
import { supabase } from '@/lib/supabase';

export type Profile = {
  display_name: string | null; avatar_path: string | null; favorite_genres: number[];
  favorite_platforms: string[]; catalog_region: string | null; language: string | null; avatarUrl: string | null;
};
export type SkipPrefs = { enabled: boolean; general: Record<string, boolean>; platforms: Record<string, Record<string, boolean>> };
export const SKIP_DEFAULT: SkipPrefs = {
  enabled: true, general: { intro: true, recap: true, credits: false, next: false, continue: false, previews: false }, platforms: {},
};
export type Settings = { smart_skip: SkipPrefs; track_history: boolean; app: { lang?: string; catalogRegion?: string | null; myPlatforms?: string[]; quickPlatforms?: string[] } };

// Genres TMDB proposés (profil, filtres de « Ce soir ») ; libellés dans profile.genreNames
export const GENRES = [28, 12, 16, 35, 80, 99, 18, 10751, 14, 36, 27, 10402, 9648, 10749, 878, 53, 10752, 37];

const now = () => new Date().toISOString();

export function useProfile() {
  const uid = useSession().session?.user.id;
  return useQuery({
    queryKey: ['profile', uid],
    enabled: !!uid,
    queryFn: async (): Promise<Profile> => {
      const { data, error } = await supabase.from('profiles')
        .select('display_name, avatar_path, favorite_genres, favorite_platforms, catalog_region, language').maybeSingle();
      if (error) throw error;
      let avatarUrl: string | null = null;
      if (data?.avatar_path) {
        const { data: signed } = await supabase.storage.from('avatars').createSignedUrl(data.avatar_path, 3600);
        avatarUrl = signed?.signedUrl ?? null;
      }
      return { display_name: null, avatar_path: null, favorite_genres: [], favorite_platforms: [], catalog_region: null, language: null, ...data, avatarUrl };
    },
  });
}

export function useSettings() {
  const uid = useSession().session?.user.id;
  return useQuery({
    queryKey: ['settings', uid],
    enabled: !!uid,
    queryFn: async (): Promise<Settings> => {
      const { data, error } = await supabase.from('user_settings').select('key, value');
      if (error) throw error;
      const by = Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
      const skip = by.smart_skip && typeof by.smart_skip === 'object' ? { ...SKIP_DEFAULT, ...by.smart_skip } : SKIP_DEFAULT;
      return { smart_skip: skip, track_history: by.track_history !== false, app: by.app && typeof by.app === 'object' ? by.app : {} };
    },
  });
}

export function useEntitlement() {
  const uid = useSession().session?.user.id;
  return useQuery({
    queryKey: ['entitlement', uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data } = await supabase.from('entitlements').select('plan, status, max_screens, primary_controller_device_id, valid_until').maybeSingle();
      return data as { plan: string; status: string; max_screens: number; primary_controller_device_id: string | null; valid_until: string | null } | null;
    },
  });
}

/** Modifications du profil et des réglages ; les écrans concernés sont rechargés après chaque enregistrement. */
export function useProfileActions() {
  const uid = useSession().session?.user.id;
  const client = useQueryClient();
  const refresh = (...keys: string[]) => Promise.all(keys.map((k) => client.invalidateQueries({ queryKey: [k, uid] })));

  const update = useMutation({
    mutationFn: async (patch: Partial<Omit<Profile, 'avatarUrl'>>) => {
      const { error } = await supabase.from('profiles').update({ ...patch, updated_at: now() }).eq('user_id', uid!);
      if (error) throw error;
    },
    onSuccess: () => refresh('profile', 'catalogPrefs'),
  });

  // Réglage du compte : l'extension le reçoit en temps réel et l'applique
  const saveSetting = useMutation({
    mutationFn: async ({ key, value }: { key: keyof Settings; value: unknown }) => {
      const { error } = await supabase.from('user_settings').upsert({ user_id: uid!, key, value, updated_at: now() });
      if (error) throw error;
    },
    onMutate: async ({ key, value }) => {
      // Affichage immédiat ; la valeur du serveur fait foi au rechargement
      client.setQueryData<Settings>(['settings', uid], (s) => (s ? { ...s, [key]: value } : s));
    },
    onSettled: () => refresh('settings'),
  });

  /** Photo : carrée, réduite à 256 px en JPEG, dans le dossier privé du compte. */
  const setPhoto = useMutation({
    mutationFn: async (uri: string) => {
      const ref = await ImageManipulator.manipulate(uri).resize({ width: 256, height: 256 }).renderAsync();
      const img = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.85, base64: true });
      const bytes = Uint8Array.from(atob(img.base64 ?? ''), (c) => c.charCodeAt(0));
      const path = `${uid}/avatar.jpg`;
      const { error } = await supabase.storage.from('avatars').upload(path, bytes, { upsert: true, contentType: 'image/jpeg' });
      if (error) throw error;
      const { error: e2 } = await supabase.from('profiles').update({ avatar_path: path, updated_at: now() }).eq('user_id', uid!);
      if (e2) throw e2;
    },
    onSuccess: () => refresh('profile'),
  });

  const removePhoto = useMutation({
    mutationFn: async (path: string) => {
      await supabase.storage.from('avatars').remove([path]);
      const { error } = await supabase.from('profiles').update({ avatar_path: null, updated_at: now() }).eq('user_id', uid!);
      if (error) throw error;
    },
    onSuccess: () => refresh('profile'),
  });

  return { update, saveSetting, setPhoto, removePhoto };
}

/** Suppression définitive : sessions, appareils et données (fonction delete-account). */
export async function deleteAccount(): Promise<'ok' | 'reauth' | 'error'> {
  const { data, error } = await supabase.functions.invoke('delete-account', { body: {} });
  if (error) {
    const body = error instanceof FunctionsHttpError ? await error.context.json().catch(() => null) : null;
    return body?.error === 'reauth_required' ? 'reauth' : 'error';
  }
  if (!data?.ok) return 'error';
  await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  return 'ok';
}

export const initials = (name: string) =>
  name.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
