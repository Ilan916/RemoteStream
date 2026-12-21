// Compte (mode connecté) : identité propre de cette extension et appairage au compte.
// L'extension n'utilise jamais le compte de l'utilisateur : elle ouvre une session anonyme
// Supabase (son identité d'appareil), reliée au compte quand le téléphone saisit son code.
// Session gardée dans chrome.storage.local ; configuration publique intégrée (config.js),
// le serveur local restant un repli.
// Chargé par background.js (importScripts), après vendor/supabase.js.

var Cloud = (() => {
  const CAPABILITIES = ['navigate', 'playback', 'search', 'tracks', 'fullscreen', 'smart_skip', 'tracking'];
  let cfg = null;
  let client = null;
  let pairing = null; // { code, expiresAt } en attente de saisie sur le téléphone

  // Stockage de session pour supabase-js : chrome.storage au lieu de localStorage (absent ici)
  const storage = {
    getItem: async (k) => (await chrome.storage.local.get(k))[k] ?? null,
    setItem: (k, v) => chrome.storage.local.set({ [k]: v }),
    removeItem: (k) => chrome.storage.local.remove(k),
  };
  const SESSION_KEY = 'stream-remote-device-auth';

  async function config() {
    if (cfg) return cfg;
    if (self.CLOUD_CONFIG && CLOUD_CONFIG.supabaseUrl && CLOUD_CONFIG.supabaseKey) return (cfg = CLOUD_CONFIG);
    try {
      const http = (await serverUrl()).replace(/^ws/, 'http').replace(/\/ws\/?$/, '');
      const c = await (await fetch(`${http}/config.json`, { cache: 'no-store' })).json();
      if (c && c.supabaseUrl && c.supabaseKey) {
        cfg = c;
        await chrome.storage.local.set({ cloudConfig: c }); // gardée pour quand le serveur est arrêté
      }
    } catch {
      /* serveur arrêté : configuration enregistrée */
    }
    if (!cfg) cfg = (await chrome.storage.local.get('cloudConfig')).cloudConfig || null;
    return cfg;
  }

  async function sb() {
    if (client) return client;
    const c = await config();
    if (!c) return null;
    client = supabase.createClient(c.supabaseUrl, c.supabaseKey, {
      auth: { storage, storageKey: SESSION_KEY, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    });
    return client;
  }

  // Identité de l'appareil : créée une fois, puis renouvelée automatiquement
  async function identity() {
    const c = await sb();
    if (!c) throw new Error('no_config');
    const { data } = await c.auth.getSession();
    if (!data.session) {
      const { error } = await c.auth.signInAnonymously();
      if (error) throw error;
    }
    return c;
  }

  // Identité supprimée côté serveur (appareil révoqué) : on repart d'une identité neuve
  async function resetIdentity() {
    pairing = null;
    await storage.removeItem(SESSION_KEY);
    client = null;
  }

  const defaultName = () => {
    const p = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '';
    const os = /mac/i.test(p) ? 'Mac' : /win/i.test(p) ? 'Windows' : /linux|cros/i.test(p) ? 'Linux' : '';
    return os ? `Chrome · ${os}` : 'Chrome';
  };

  async function ownDevice(c) {
    const { data, error } = await c.from('devices').select('id, name, revoked_at').maybeSingle();
    if (error) throw error;
    return data && !data.revoked_at ? data : null;
  }

  // État pour le popup : associé (nom), ou code d'appairage à saisir sur le téléphone
  async function state(retry = true) {
    if (!(await config())) return { available: false };
    try {
      const c = await identity();
      const device = await ownDevice(c);
      if (device) {
        pairing = null;
        await chrome.storage.local.set({ cloudDevice: { id: device.id, name: device.name } });
        ensureChannel(device.id).catch(() => {});
        return { available: true, paired: true, deviceId: device.id, name: device.name };
      }
      await chrome.storage.local.remove('cloudDevice');
      stopChannel();
      if (!pairing || pairing.expiresAt - Date.now() < 30000) {
        const { data, error } = await c.rpc('create_pairing_code', { p_kind: 'browser_extension', p_name: defaultName(), p_capabilities: CAPABILITIES });
        if (error) throw error;
        const row = Array.isArray(data) ? data[0] : data;
        pairing = { code: row.code, expiresAt: Date.parse(row.expires_at) };
      }
      return { available: true, paired: false, code: pairing.code, expiresAt: pairing.expiresAt };
    } catch (err) {
      const msg = String((err && err.message) || err);
      // Session d'une identité supprimée (révocation) : une seule nouvelle tentative, identité neuve
      if (retry && /user_not_found|not found|foreign key|invalid claim|jwt|refresh/i.test(msg)) {
        await resetIdentity();
        return state(false);
      }
      return { available: true, error: msg };
    }
  }

  // Dissociation depuis le popup : l'appareil se retire du compte et son identité est supprimée
  async function unpair() {
    stopChannel();
    const c = await identity();
    await c.functions.invoke('revoke-device', { body: { self: true } });
    await chrome.storage.local.remove('cloudDevice');
    await resetIdentity();
  }

  // ---------- Canal de commandes (mode compte) ----------
  // Canal privé device:<id> : commandes du téléphone (event « cmd ») et retours de l'extension
  // (event « host », même format que le relais local). Seule la télécommande qui détient le bail
  // en cours (jeton dont le hash est dans control_leases) est obéie : vérification faite ici,
  // sur l'appareil cible, et pas seulement par l'interface du téléphone.
  let channel = null;
  let channelDevice = null;
  let leaseHash = null;
  let handlers = {};
  let lastStatus = '';
  let lastStatusAt = 0;

  const sha256 = async (text) =>
    [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))]
      .map((b) => b.toString(16).padStart(2, '0')).join('');

  async function refreshLease() {
    const c = await sb();
    const { data } = await c.from('control_leases').select('token_hash').eq('target_device_id', channelDevice).maybeSingle();
    leaseHash = data ? data.token_hash : null;
  }

  async function onCommand(p) {
    if (!p || typeof p.cmd !== 'string') return;
    const valid = async () => !!leaseHash && typeof p.token === 'string' && (await sha256(p.token)) === leaseHash;
    // Bail tout juste changé : le changement peut arriver après la première commande, on relit une fois
    if (!(await valid())) await refreshLease();
    if (!(await valid())) return broadcast({ type: 'error', code: 'control_revoked', to: p.from });
    const { token, epoch, from, ...cmd } = p;
    if (handlers.onCommand) handlers.onCommand(cmd);
  }

  function controllersCount() {
    if (!channel) return 0;
    return Object.values(channel.presenceState()).flat().filter((m) => m.role === 'controller').length;
  }

  async function ensureChannel(deviceId) {
    if (channel && channelDevice === deviceId && ['joined', 'joining'].includes(channel.state)) return;
    stopChannel();
    const c = await identity();
    await c.realtime.setAuth(); // canal privé : autorisé par les règles de la base (appareil du compte)
    channelDevice = deviceId;
    await refreshLease();
    loadSettings().catch(() => {});
    channel = c.channel(`device:${deviceId}`, { config: { private: true, presence: { key: deviceId } } })
      .on('broadcast', { event: 'cmd' }, ({ payload }) => onCommand(payload))
      .on('presence', { event: 'sync' }, () => handlers.onControllers && handlers.onControllers(controllersCount()))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'control_leases', filter: `target_device_id=eq.${deviceId}` },
        (change) => (leaseHash = change.new ? change.new.token_hash : null))
      // Réglages du compte (Smart Skip, historique) : modifiés depuis le téléphone, appliqués ici
      .on('postgres_changes', { event: '*', schema: 'public', table: 'user_settings' }, (change) => change.new && applySetting(change.new))
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') channel.track({ role: 'target' });
        // Accès refusé (appareil révoqué) ou coupure : nouvelle tentative au prochain réveil
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') stopChannel();
      });
  }

  function stopChannel() {
    if (channel) client && client.removeChannel(channel);
    channel = null;
    channelDevice = null;
    leaseHash = null;
    if (handlers.onControllers) handlers.onControllers(0);
  }

  // Envoi vers les télécommandes du compte. L'état de lecture n'est renvoyé que s'il change ;
  // quand seule la position avance, une fois toutes les 2 s (quota de messages Realtime).
  function broadcast(obj) {
    if (!channel || channel.state !== 'joined') return;
    if (obj.type === 'status') {
      const key = JSON.stringify({ ...obj, currentTime: 0 });
      const now = Date.now();
      if (key === lastStatus && now - lastStatusAt < 2000) return;
      lastStatus = key;
      lastStatusAt = now;
    }
    channel.send({ type: 'broadcast', event: 'host', payload: obj });
  }

  // Au réveil du service worker : reprend le canal si l'extension est associée
  async function resume() {
    const { cloudDevice } = await chrome.storage.local.get('cloudDevice');
    if (!cloudDevice || !(await config())) return;
    const c = await identity().catch(() => null);
    const device = c && (await ownDevice(c).catch(() => null));
    if (device) return ensureChannel(device.id);
    stopChannel(); // retirée du compte entre-temps
    await chrome.storage.local.remove('cloudDevice');
  }

  // Réglages du compte → chrome.storage (lu par les onglets et le script de fond)
  function applySetting(row) {
    if (row.key === 'smart_skip' && row.value && typeof row.value === 'object') chrome.storage.local.set({ smartSkip: row.value });
    if (row.key === 'track_history') chrome.storage.local.set({ trackHistory: row.value !== false });
  }
  async function loadSettings() {
    const c = await sb();
    const { data } = await c.from('user_settings').select('key, value').in('key', ['smart_skip', 'track_history']);
    (data || []).forEach(applySetting);
  }

  const paired = async () => !!(await chrome.storage.local.get('cloudDevice')).cloudDevice;
  async function recordEvents(events) {
    const c = await identity();
    const { error } = await c.rpc('record_watch_events', { p_events: events });
    if (error) throw error;
  }

  return { state, unpair, resume, broadcast, paired, recordEvents, client: sb, setHandlers: (h) => (handlers = h) };
})();
