// Client Supabase de l'appli : session gardée dans le trousseau sécurisé du téléphone
// (expo-secure-store), renouvelée automatiquement tant que l'appli est au premier plan.
// Seule la clé publique est embarquée ; tout accès aux données passe par les règles RLS.
import { createClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { AppState } from 'react-native';

// Le trousseau limite la taille des valeurs sur certaines versions d'iOS : la session est
// découpée en morceaux de 1 800 caractères (clé.n), avec le nombre de morceaux sous la clé.
const CHUNK = 1800;
const safeKey = (k: string) => k.replace(/[^A-Za-z0-9._-]/g, '_');
const secureStorage = {
  async getItem(key: string) {
    const k = safeKey(key);
    const count = Number(await SecureStore.getItemAsync(k));
    if (!count) return null;
    const parts = await Promise.all(Array.from({ length: count }, (_, i) => SecureStore.getItemAsync(`${k}.${i}`)));
    return parts.some((p) => p === null) ? null : parts.join('');
  },
  async setItem(key: string, value: string) {
    const k = safeKey(key);
    const old = Number(await SecureStore.getItemAsync(k)) || 0;
    const parts = value.match(new RegExp(`[\\s\\S]{1,${CHUNK}}`, 'g')) ?? [''];
    await Promise.all(parts.map((p, i) => SecureStore.setItemAsync(`${k}.${i}`, p)));
    await SecureStore.setItemAsync(k, String(parts.length));
    for (let i = parts.length; i < old; i++) await SecureStore.deleteItemAsync(`${k}.${i}`);
  },
  async removeItem(key: string) {
    const k = safeKey(key);
    const count = Number(await SecureStore.getItemAsync(k)) || 0;
    for (let i = 0; i < count; i++) await SecureStore.deleteItemAsync(`${k}.${i}`);
    await SecureStore.deleteItemAsync(k);
  },
};

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;
if (!url || !key) throw new Error('Configuration Supabase absente : copier app/.env.example en app/.env');

export const supabase = createClient(url, key, {
  auth: {
    storage: secureStorage,
    storageKey: 'playremo-auth',
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false, // pas de navigateur : les liens profonds sont traités à la main
    flowType: 'pkce',
  },
});

// Renouvellement de session seulement au premier plan (recommandation Supabase pour le mobile)
AppState.addEventListener('change', (state) => {
  if (state === 'active') supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});
