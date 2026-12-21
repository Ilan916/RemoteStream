// Compte (mode connecté) : identité propre de cette extension et appairage au compte.
// L'extension n'utilise jamais le compte de l'utilisateur : elle ouvre une session anonyme
// Supabase (son identité d'appareil), reliée au compte quand le téléphone saisit son code.
// Session gardée dans chrome.storage.local ; configuration publique lue sur le serveur local.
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
        return { available: true, paired: true, deviceId: device.id, name: device.name };
      }
      await chrome.storage.local.remove('cloudDevice');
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
    const c = await identity();
    await c.functions.invoke('revoke-device', { body: { self: true } });
    await chrome.storage.local.remove('cloudDevice');
    await resetIdentity();
  }

  return { state, unpair, client: sb };
})();
