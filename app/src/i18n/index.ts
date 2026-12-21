// Traductions playremo (français par défaut, anglais). Même principe que la PWA :
// clés hiérarchiques, variables {param}, pluriel avec .one / .other, repli sur le français.
// Langue : choix de l'utilisateur, sinon celle du téléphone. Ajouter une langue = un fichier JSON.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import { useSyncExternalStore } from 'react';

import en from './en.json';
import fr from './fr.json';

type Dict = { [k: string]: string | Dict };
const DICTS: Record<string, Dict> = { fr, en };
export const LANGUAGES = [
  { code: 'fr', name: 'Français', locale: 'fr-FR' },
  { code: 'en', name: 'English', locale: 'en-US' },
] as const;
const DEFAULT = 'fr';
const PREF_KEY = 'playremo.lang';

let preference: string = 'system';
let lang: string = DEFAULT;
const listeners = new Set<() => void>();

const systemLang = () => {
  for (const l of getLocales()) if (l.languageCode && DICTS[l.languageCode]) return l.languageCode;
  return DEFAULT;
};
const resolve = (p: string) => (p !== 'system' && DICTS[p] ? p : systemLang());

const lookup = (d: Dict, key: string) =>
  key.split('.').reduce<string | Dict | undefined>((o, k) => (o && typeof o === 'object' ? o[k] : undefined), d);

export function t(key: string, params: Record<string, string | number> = {}): string {
  const s = lookup(DICTS[lang], key) ?? lookup(DICTS[DEFAULT], key);
  if (typeof s !== 'string') return key; // clé manquante : visible, pour la corriger
  return s.replace(/\{(\w+)\}/g, (_, k) => String(params[k] ?? ''));
}
export const tn = (key: string, count: number, params: Record<string, string | number> = {}) =>
  t(`${key}.${count === 1 ? 'one' : 'other'}`, { count, ...params });

export async function initI18n() {
  preference = (await AsyncStorage.getItem(PREF_KEY)) || 'system';
  lang = resolve(preference);
}
export async function setLanguage(p: string) {
  preference = p;
  lang = resolve(p);
  await AsyncStorage.setItem(PREF_KEY, p);
  listeners.forEach((fn) => fn());
}
export const getLanguage = () => ({ lang, preference, locale: LANGUAGES.find((l) => l.code === lang)?.locale ?? 'fr-FR' });

// Composants : se re-rendent au changement de langue
export function useI18n() {
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => lang,
  );
  return { t, tn, lang };
}
