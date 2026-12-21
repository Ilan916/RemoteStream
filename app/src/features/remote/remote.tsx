// Pilotage de l'ordinateur (portage de pwa/cloud.js) : canal privé `device:<id>` de Supabase
// Realtime, présence de l'extension, et bail de contrôle exclusif. Le jeton du bail accompagne
// chaque commande ; l'extension le vérifie. On ne prend le contrôle tout seul que si personne
// ne l'a ; sinon il faut le demander (« Prendre le contrôle »).
// Messages de l'extension : status, tracks, results, skipEvent, error (voir pwa/app.js).
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { RealtimeChannel } from '@supabase/supabase-js';
import * as Haptics from 'expo-haptics';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { getControllerId, registerController } from '@/features/devices/devices';
import { useSession } from '@/features/auth/session';
import { supabase } from '@/lib/supabase';

export type HostStatus = {
  site?: string; focused?: string; hasVideo?: boolean; title?: string; paused?: boolean;
  currentTime?: number; duration?: number; inPlayer?: boolean; artwork?: string;
  can?: { skip?: false | 'intro' | 'recap'; tracks?: boolean } | null; volume?: number; muted?: boolean;
};
export type Track = { id: string; label: string; active?: boolean };
export type Tracks = { audio: Track[]; subtitles: Track[] } | 'unsupported' | null;
export type Results = { q?: string; items: { i: number; label: string; img?: string }[] } | null;
// Suivi de l'ouverture d'un titre lancé depuis la recherche (messages « watchStatus » de l'extension)
export const WATCH_STATES = ['opening', 'on_title', 'playing', 'login_required', 'subscription_required', 'purchase_required', 'choose_result', 'failed'] as const;
export type Watch = { state: (typeof WATCH_STATES)[number]; service?: string; title?: string; at: number } | null;
type Control = 'mine' | 'other' | 'none';
export type SendResult = 'ok' | 'noTarget' | 'offline' | 'notMine';

type RemoteState = {
  ready: boolean; // première recherche de l'ordinateur terminée
  target: { id: string; name: string } | null;
  connected: boolean; // extension présente sur le canal (Chrome ouvert)
  control: Control;
  holderName: string;
  status: HostStatus;
  tracks: Tracks;
  results: Results;
  watch: Watch;
  /** Automatisations Smart Skip prises en charge, par plateforme (envoyées par l'extension) */
  skipSupport: Record<string, string[]> | null;
  notice: { kind: 'lost' | 'error'; text: string; at: number } | null;
};
type RemoteApi = RemoteState & {
  send: (cmd: string, extra?: Record<string, unknown>) => SendResult;
  takeControl: () => Promise<boolean>;
  refresh: () => void; // après un appairage ou une suppression d'appareil
};

const TARGET_KEY = 'playremo.targetDeviceId';
const leaseKey = (target: string) => `playremo.lease:${target}`;
const EMPTY: RemoteState = {
  ready: false, target: null, connected: false, control: 'none', holderName: '', status: {}, tracks: null, results: null, watch: null, skipSupport: null, notice: null,
};
const SIGNED_OUT: RemoteState = { ...EMPTY, ready: true };
const RemoteContext = createContext<RemoteApi>({ ...EMPTY, send: () => 'noTarget', takeControl: async () => false, refresh: () => {} });
export const useRemote = () => useContext(RemoteContext);

async function deviceName(id: string) {
  const { data } = await supabase.from('devices').select('name').eq('id', id).maybeSingle();
  return data?.name ?? '';
}

// Ordinateur piloté : celui choisi avant, sinon le seul associé (ou le premier).
async function pickTarget() {
  const saved = await AsyncStorage.getItem(TARGET_KEY);
  const { data } = await supabase.from('devices').select('id, name').eq('role', 'target').is('revoked_at', null).order('created_at');
  const list = (data ?? []) as { id: string; name: string }[];
  const target = list.find((d) => d.id === saved) ?? list[0] ?? null;
  if (target) await AsyncStorage.setItem(TARGET_KEY, target.id);
  else await AsyncStorage.removeItem(TARGET_KEY);
  return target;
}

export function RemoteProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const userId = session?.user.id ?? null;
  const [state, setState] = useState<RemoteState>(EMPTY);
  const [generation, setGeneration] = useState(0);
  const channel = useRef<RealtimeChannel | null>(null);
  const lease = useRef<{ token: string; epoch: number } | null>(null);
  const live = useRef(state);
  useEffect(() => { live.current = state; }, [state]);
  const patch = useCallback((p: Partial<RemoteState>) => setState((s) => ({ ...s, ...p })), []);

  const takeControlFor = useCallback(async (targetId: string) => {
    const controllerId = getControllerId();
    const { data, error } = await supabase.rpc('take_control', { p_target: targetId, p_controller: controllerId });
    if (error || !data) return false;
    const row = Array.isArray(data) ? data[0] : data;
    lease.current = { token: row.token, epoch: row.epoch };
    await AsyncStorage.setItem(leaseKey(targetId), JSON.stringify(lease.current));
    patch({ control: 'mine', holderName: '' });
    return true;
  }, [patch]);

  // Bail actuel → état du contrôle. Le jeton gardé localement ne vaut que pour l'epoch en cours.
  const readLease = useCallback(async (targetId: string) => {
    const controllerId = getControllerId();
    const { data } = await supabase.from('control_leases').select('controller_device_id, epoch').eq('target_device_id', targetId).maybeSingle();
    const stored = JSON.parse((await AsyncStorage.getItem(leaseKey(targetId))) ?? 'null');
    if (data?.controller_device_id === controllerId && stored?.epoch === data?.epoch) {
      lease.current = stored;
      patch({ control: 'mine' });
    } else if (data?.controller_device_id && data.controller_device_id !== controllerId) {
      lease.current = null;
      patch({ control: 'other', holderName: await deviceName(data.controller_device_id) });
    } else {
      await takeControlFor(targetId); // libre : personne à évincer
    }
  }, [patch, takeControlFor]);

  const rawSend = useCallback((msg: Record<string, unknown>) => {
    const ch = channel.current;
    if (!ch || ch.state !== 'joined' || live.current.control !== 'mine' || !lease.current) return false;
    ch.send({ type: 'broadcast', event: 'cmd', payload: { ...msg, token: lease.current.token, epoch: lease.current.epoch, from: getControllerId() } });
    return true;
  }, []);

  // Connexion au canal de l'ordinateur (relancée à chaque changement de compte ou après un appairage)
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      await registerController();
      if (cancelled) return;
      setState(EMPTY); // pas d'état d'un compte précédent
      const target = await pickTarget();
      const controllerId = getControllerId();
      if (cancelled) return;
      if (!target || !controllerId) return setState({ ...EMPTY, ready: true });
      setState({ ...EMPTY, ready: true, target });
      await supabase.realtime.setAuth();
      const ch = supabase.channel(`device:${target.id}`, { config: { private: true, presence: { key: controllerId } } });
      channel.current = ch;
      ch.on('broadcast', { event: 'host' }, ({ payload }) => {
        if (!payload || (payload.to && payload.to !== controllerId)) return;
        if (payload.type === 'status') patch({ status: payload });
        else if (payload.type === 'tracks') patch({ tracks: payload.unsupported ? 'unsupported' : { audio: payload.audio ?? [], subtitles: payload.subtitles ?? [] } });
        else if (payload.type === 'results') patch({ results: { q: payload.q, items: payload.items ?? [] } });
        else if (payload.type === 'skipPrefs' && payload.support && typeof payload.support === 'object') patch({ skipSupport: payload.support });
        else if (payload.type === 'watchStatus' && (WATCH_STATES as readonly string[]).includes(payload.state)) {
          patch({ watch: { state: payload.state, service: payload.service, title: payload.title, at: Date.now() } });
        } else if (payload.type === 'error') patch({ notice: { kind: 'error', text: String(payload.code ?? payload.message ?? ''), at: Date.now() } });
      })
        .on('presence', { event: 'sync' }, () => {
          const present = Object.values(ch.presenceState()).flat().some((m) => (m as { role?: string }).role === 'target');
          if (present !== live.current.connected) patch({ connected: present });
        })
        // Bail repris par une autre télécommande : jeton invalide, on le signale
        .on('postgres_changes', { event: '*', schema: 'public', table: 'control_leases', filter: `target_device_id=eq.${target.id}` }, async (change) => {
          const next = (change.new ?? {}) as { controller_device_id?: string; epoch?: number };
          if (next.controller_device_id === controllerId && lease.current?.epoch === next.epoch) return;
          if (next.controller_device_id && next.controller_device_id !== controllerId) {
            const wasMine = live.current.control === 'mine';
            lease.current = null;
            await AsyncStorage.removeItem(leaseKey(target.id));
            const name = await deviceName(next.controller_device_id);
            patch({ control: 'other', holderName: name, ...(wasMine ? { notice: { kind: 'lost', text: name, at: Date.now() } } : {}) });
          } else if (!next.controller_device_id) {
            lease.current = null;
            patch({ control: 'none' });
          }
        })
        .subscribe((s) => {
          if (s === 'SUBSCRIBED') ch.track({ role: 'controller', device: controllerId });
        });
      await readLease(target.id);
    })().catch(() => patch({ ready: true }));
    return () => {
      cancelled = true;
      if (channel.current) supabase.removeChannel(channel.current);
      channel.current = null;
      lease.current = null;
    };
  }, [userId, generation, patch, readLease]);

  // Ordinateur joignable et contrôle obtenu : on demande ce que Smart Skip sait faire sur chaque plateforme
  useEffect(() => {
    if (state.connected && state.control === 'mine') rawSend({ type: 'cmd', cmd: 'getSkipPrefs' });
  }, [state.connected, state.control, rawSend]);

  // Retour au premier plan : l'état du bail a pu changer pendant que l'appli dormait
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      const target = live.current.target;
      if (s === 'active' && target) readLease(target.id).catch(() => {});
    });
    return () => sub.remove();
  }, [readLease]);

  const send = useCallback((cmd: string, extra: Record<string, unknown> = {}): SendResult => {
    const s = live.current;
    if (!s.target) return 'noTarget';
    if (!s.connected) return 'offline';
    if (s.control !== 'mine') return 'notMine';
    Haptics.selectionAsync().catch(() => {});
    // type et cmd en dernier : un champ de la commande ne doit jamais les écraser
    return rawSend({ ...extra, type: 'cmd', cmd }) ? 'ok' : 'offline';
  }, [rawSend]);

  const takeControl = useCallback(async () => {
    const target = live.current.target;
    return target ? takeControlFor(target.id) : false;
  }, [takeControlFor]);

  const refresh = useCallback(() => setGeneration((g) => g + 1), []);

  // Sans compte : rien à piloter
  const shown = userId ? state : SIGNED_OUT;
  return <RemoteContext.Provider value={{ ...shown, send, takeControl, refresh }}>{children}</RemoteContext.Provider>;
}
