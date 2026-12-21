// Traductions playremo (français par défaut, anglais). Même principe que la PWA :
// clés hiérarchiques, variables {param}, pluriel avec .one / .other, repli sur le français.
// Langue : choix de l'utilisateur, sinon celle du téléphone. Ajouter une langue = un fichier JSON.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import { createContext, createElement, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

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
  notify?.({ lang, preference });
}
export async function setLanguage(p: string) {
  preference = p;
  lang = resolve(p);
  await AsyncStorage.setItem(PREF_KEY, p);
  notify?.({ lang, preference });
}
export const getLanguage = () => ({ lang, preference, locale: LANGUAGES.find((l) => l.code === lang)?.locale ?? 'fr-FR' });

// Composants : la langue vit dans un état React à la racine (I18nProvider) ; un changement
// re-rend tout l'arbre par le contexte. t et tn changent d'identité avec la langue.
type LangState = { lang: string; preference: string };
const Ctx = createContext<LangState>({ lang, preference });
let notify: ((s: LangState) => void) | null = null;

export function I18nProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<LangState>({ lang, preference });
  useEffect(() => {
    notify = setState;
    return () => { notify = null; };
  }, []);
  return createElement(Ctx.Provider, { value: state }, children);
}

export function useI18n() {
  const state = useContext(Ctx);
  const fns = useMemo(() => ({
    t: (k: string, p?: Record<string, string | number>) => t(k, p),
    tn: (k: string, c: number, p?: Record<string, string | number>) => tn(k, c, p),
  // eslint-disable-next-line react-hooks/exhaustive-deps -- recréées à chaque changement de langue
  }), [state.lang]);
  return { ...fns, ...state, locale: LANGUAGES.find((l) => l.code === state.lang)?.locale ?? 'fr-FR' };
}
