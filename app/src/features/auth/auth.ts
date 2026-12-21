// Connexion au compte : e-mail (connexion, inscription, mot de passe oublié), Google, et
// liens reçus par e-mail. Flux PKCE : chaque lien ou retour de Google revient dans l'appli
// sur playremo://auth/callback?code=… (exp://…/--/auth/callback dans Expo Go), et le code
// est échangé contre une session sur ce téléphone.
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AuthError } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import { t } from '@/i18n';
import { supabase } from '@/lib/supabase';

const KNOWN = [
  'invalid_credentials', 'email_not_confirmed', 'user_already_exists', 'weak_password', 'same_password',
  'over_email_send_rate_limit', 'over_request_rate_limit', 'email_address_invalid', 'missing_password',
];

/** Message lisible pour une erreur Supabase Auth (codes documentés, sinon réseau ou inconnu). */
export function authMessage(error: AuthError | Error | null | undefined): string {
  const e = error as (AuthError & { code?: string }) | null | undefined;
  if (!e) return '';
  const code = e.code && KNOWN.includes(e.code) ? e.code
    : e.status === 0 || e.name === 'AuthRetryableFetchError' ? 'network' : 'unknown';
  return t(`auth.errors.${code}`);
}

/** Adresse de retour dans l'appli ; `next=reset` mène au choix du nouveau mot de passe. */
export const callbackUrl = (next?: 'reset') => Linking.createURL('auth/callback', next ? { queryParams: { next } } : {});

export const signIn = (email: string, password: string) =>
  supabase.auth.signInWithPassword({ email: email.trim(), password });

export const signUp = (email: string, password: string) =>
  supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: callbackUrl() } });

export const sendReset = (email: string) =>
  supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: callbackUrl('reset') });

export const resendConfirm = (email: string) =>
  supabase.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: callbackUrl() } });

/** Google dans une fenêtre de navigation sécurisée, puis retour dans l'appli avec le code. */
export async function signInWithGoogle(): Promise<{ error: AuthError | Error | null; cancelled?: boolean }> {
  const redirectTo = callbackUrl();
  const { data, error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, skipBrowserRedirect: true } });
  if (error || !data.url) return { error: error ?? new Error('no_url') };
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return { error: null, cancelled: true };
  return exchangeFromUrl(result.url);
}

/** Échange le code d'une adresse de retour contre une session. */
export async function exchangeFromUrl(url: string): Promise<{ error: AuthError | Error | null }> {
  const { queryParams } = Linking.parse(url);
  const code = typeof queryParams?.code === 'string' ? queryParams.code : null;
  if (!code) return { error: new Error(String(queryParams?.error_description ?? 'no_code')) };
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  return { error };
}

/** Retour d'un lien e-mail ou de Google : vrai si une session est ouverte. Sur Android, Google
 * peut rouvrir le lien après un échange déjà fait : la session présente suffit alors. */
export async function completeRedirect(code?: string): Promise<boolean> {
  const { error } = code ? await supabase.auth.exchangeCodeForSession(code) : { error: new Error('no_code') };
  if (!error) return true;
  const { data } = await supabase.auth.getSession();
  return !!data.session;
}

export const updatePassword = (password: string) => supabase.auth.updateUser({ password });
export const signOut = () => supabase.auth.signOut();

// ---------- Présentation : montrée une seule fois ----------
const ONBOARDED_KEY = 'playremo.onboarded';
let onboarded = true;
export async function loadOnboarded() {
  onboarded = (await AsyncStorage.getItem(ONBOARDED_KEY).catch(() => '1')) === '1';
}
export const isOnboarded = () => onboarded;
export function markOnboarded() {
  onboarded = true;
  AsyncStorage.setItem(ONBOARDED_KEY, '1').catch(() => {});
}
