// Comptes (Supabase Auth) : session persistante et renouvelée, PKCE, e-mail et Google.
// Configuration lue sur le serveur local (/config.json) : adresse du projet et clé publique
// seulement. Sans configuration ou hors ligne au premier lancement, l'appli reste en mode invité.
window.Auth = (() => {
  let client = null;
  let config = null;
  let session = null;
  let recovery = false; // arrivée par le lien « mot de passe oublié »
  const listeners = [];

  async function init() {
    try {
      config = await (await fetch('config.json', { cache: 'no-store' })).json();
    } catch {
      config = null;
    }
    if (!config || !config.supabaseUrl || !config.supabaseKey || !window.supabase) return;
    client = window.supabase.createClient(config.supabaseUrl, config.supabaseKey, {
      auth: {
        flowType: 'pkce', // code + vérificateur, échangé au retour de Google ou d'un lien e-mail
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'stream-remote-auth',
      },
    });
    client.auth.onAuthStateChange((event, s) => {
      session = s;
      if (event === 'PASSWORD_RECOVERY') recovery = true;
      // Après l'échange du code, l'adresse garde ?code=… : on la nettoie
      if (location.search.includes('code=')) history.replaceState(null, '', location.pathname + location.hash);
      listeners.forEach((fn) => fn(event, s));
    });
    const { data } = await client.auth.getSession(); // attend l'échange éventuel du code
    session = data.session;
  }

  // Erreurs Supabase → clé de traduction (auth.errors.<code>)
  const KNOWN = ['invalid_credentials', 'email_not_confirmed', 'user_already_exists', 'weak_password',
    'over_email_send_rate_limit', 'over_request_rate_limit', 'email_address_invalid', 'same_password', 'validation_failed'];
  function fail(error) {
    const code = KNOWN.includes(error.code) ? error.code : error.status === 0 || error.name === 'AuthRetryableFetchError' ? 'network' : 'unknown';
    throw Object.assign(new Error(code), { code });
  }
  const back = () => `${location.origin}${location.pathname}`;
  const run = async (p) => {
    const { data, error } = await p;
    if (error) fail(error);
    return data;
  };

  return {
    init,
    get available() { return !!client; },
    get client() { return client; },
    get session() { return session; },
    get user() { return session ? session.user : null; },
    get recovery() { return recovery; },
    clearRecovery: () => (recovery = false),
    // Fournisseurs affichés : configurés côté serveur (Apple n'apparaît qu'une fois activé)
    hasProvider: (p) => !!config && (config.providers || []).includes(p),
    onChange: (fn) => listeners.push(fn),
    signInWithProvider: (provider) => run(client.auth.signInWithOAuth({ provider, options: { redirectTo: back() } })),
    signIn: (email, password) => run(client.auth.signInWithPassword({ email, password })),
    signUp: (email, password) => run(client.auth.signUp({ email, password, options: { emailRedirectTo: back() } })),
    resetPassword: (email) => run(client.auth.resetPasswordForEmail(email, { redirectTo: back() })),
    updatePassword: (password) => run(client.auth.updateUser({ password })),
    signOut: () => run(client.auth.signOut()),
  };
})();
