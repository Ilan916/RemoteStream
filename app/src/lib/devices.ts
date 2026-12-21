// Appareils du compte (mêmes règles que la PWA, pwa/app.js « Mes appareils ») :
// ce téléphone s'enregistre comme télécommande, les ordinateurs (extension) sont associés
// par un code de 10 minutes, saisi ou scanné dans le QR code de l'extension.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Device from 'expo-device';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform } from 'react-native';

import { t } from '@/i18n';
import { supabase } from '@/lib/supabase';

export type DeviceRow = { id: string; name: string; kind: string; role: 'controller' | 'target' | 'companion'; last_seen_at: string | null; created_at: string };

const CONTROLLER_KEY = 'playremo.controllerId';
let controllerId: string | null = null;
export const getControllerId = () => controllerId;

let registering: Promise<void> | null = null;
/** Enregistre ce téléphone comme télécommande du compte (une fois) ; le premier devient le principal. */
export function registerController() {
  registering ??= registerNow().catch(() => { registering = null; });
  return registering;
}
async function registerNow() {
  controllerId = await AsyncStorage.getItem(CONTROLLER_KEY);
  const kind = Platform.OS === 'ios' ? 'ios_phone' : 'android_phone';
  const name = (Device.deviceName || (Platform.OS === 'ios' ? 'iPhone' : 'Android')).slice(0, 40);
  const { data, error } = await supabase.rpc('register_controller', { p_device_id: controllerId, p_kind: kind, p_name: name });
  if (error || !data) return;
  controllerId = data as string;
  await AsyncStorage.setItem(CONTROLLER_KEY, controllerId);
  const ent = await loadEntitlement();
  if (ent && !ent.primary_controller_device_id) await supabase.rpc('set_primary_controller', { p_device: controllerId });
}

export async function loadEntitlement() {
  const { data } = await supabase.from('entitlements').select('plan, status, primary_controller_device_id').maybeSingle();
  return data as { plan: string; status: string; primary_controller_device_id: string | null } | null;
}

/** Liste des appareils (actifs) et téléphone principal, rechargée à chaque retour sur l'écran. */
export function useDevices() {
  const [state, setState] = useState<{ devices: DeviceRow[]; primary: string | null; loading: boolean; error: boolean }>(
    { devices: [], primary: null, loading: true, error: false });
  const reload = useCallback(async () => {
    const [{ data, error }, ent] = await Promise.all([
      supabase.from('devices').select('id, name, kind, role, last_seen_at, created_at').is('revoked_at', null).order('created_at'),
      loadEntitlement(),
    ]);
    setState({ devices: (data as DeviceRow[]) ?? [], primary: ent?.primary_controller_device_id ?? null, loading: false, error: !!error });
  }, []);
  useFocusEffect(useCallback(() => { reload(); }, [reload]));
  return { ...state, reload };
}

// ---------- Appairage ----------
export const normCode = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '');
/** « ABCD1234 » → « ABCD-1234 » pendant la saisie. */
export const formatCode = (v: string) => {
  const c = normCode(v).slice(0, 8);
  return c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
};
/** Code lu dans un QR : adresse de la PWA (…#pair=CODE), lien playremo://pair?code=CODE, ou code seul. */
export function codeFromScan(data: string): string | null {
  const m = /[#?&](?:pair|code)=([A-Za-z0-9-]{8,9})\b/.exec(data) ?? /^\s*([A-Za-z0-9]{4}-?[A-Za-z0-9]{4})\s*$/.exec(data);
  const code = m ? normCode(m[1]) : '';
  return code.length === 8 ? code : null;
}

/** Associe l'ordinateur dont le code est donné ; renvoie son identifiant et son nom. */
export async function claimCode(code: string): Promise<{ device?: { id: string; name: string }; error?: string }> {
  const { data, error } = await supabase.rpc('claim_pairing_code', { p_code: normCode(code), p_name: null });
  if (error || !data) return { error: deviceError(error) };
  const { data: row } = await supabase.from('devices').select('id, name').eq('id', data).maybeSingle();
  return { device: { id: data as string, name: row?.name ?? t('devices.kinds.browser_extension') } };
}

export const renameDevice = (id: string, name: string) => supabase.from('devices').update({ name: name.trim().slice(0, 40) }).eq('id', id);
export const setPrimary = (id: string) => supabase.rpc('set_primary_controller', { p_device: id });
export const revokeDevice = (id: string) => supabase.functions.invoke('revoke-device', { body: { deviceId: id } });

const CODES = ['invalid_code', 'rate_limited', 'too_many_screens', 'no_access', 'account_required'];
export function deviceError(e: { message?: string } | null | undefined) {
  const code = CODES.find((c) => e && String(e.message).includes(c));
  if (code) return t(`devices.errors.${code}`);
  return e && /fetch|network/i.test(String(e.message)) ? t('auth.errors.network') : t('devices.errors.unknown');
}

/** « il y a 5 min » à partir d'une date ISO (Hermes n'a pas Intl.RelativeTimeFormat). */
export function ago(iso: string, locale: string) {
  const ms = Date.now() - Date.parse(iso);
  const min = Math.floor(ms / 60000);
  if (min < 1) return t('time.justNow');
  if (min < 60) return t('time.minutes', { n: min });
  if (min < 1440) return t('time.hours', { n: Math.floor(min / 60) });
  if (min < 10080) return t('time.days', { n: Math.floor(min / 1440) });
  return t('time.date', { date: new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short' }) });
}
