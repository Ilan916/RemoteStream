// Service worker de l'extension : garde une connexion WebSocket vers le serveur
// relais et route les commandes de la télécommande vers l'onglet de streaming.

const DEFAULT_SERVER = 'ws://localhost:8787/ws';

importScripts('services.js', 'adapters.js', 'lib/tracker-rules.js', 'vendor/supabase.js', 'config.js', 'cloud.js'); // STREAM_SERVICES, STREAM_URL_PATTERNS, Smart Skip

const SITES = Object.fromEntries(Object.entries(STREAM_SERVICES).map(([id, s]) => [id, s.url]));
const URL_PATTERNS = STREAM_URL_PATTERNS;

let ws = null;
let state = { connected: false, remotes: 0, cloudRemotes: 0, pin: null, urls: [], error: null };
// Télécommandes connectées en tout : relais local (Wi-Fi) + compte (canal Supabase)
const totalRemotes = () => state.remotes + state.cloudRemotes;
let keepAlive = null;
// Serveur arrêté : Chrome note chaque connexion refusée dans « Erreurs ».
// On espace donc les tentatives (3 s → 30 s) au lieu de réessayer en boucle.
const RETRY_MIN = 3000;
const RETRY_MAX = 30000;
let retryDelay = RETRY_MIN;
// Onglet piloté : le seul dont l'état est envoyé au téléphone (sinon plusieurs onglets
// de streaming ouverts faisaient alterner l'affichage chaque seconde)
let targetTabId = null;
const lastVideoAt = {};

// ---------- Connexion WebSocket ----------
async function serverUrl() {
  const { server } = await chrome.storage.local.get('server');
  return server || DEFAULT_SERVER;
}

let connecting = false;
async function connect() {
  // Plusieurs déclencheurs (démarrage, installation, alarme) peuvent arriver en même
  // temps : sans ce verrou on ouvrait deux sockets et chaque commande partait en double.
  if (connecting) return;
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
  connecting = true;
  let sock;
  try {
    sock = new WebSocket(`${await serverUrl()}?role=host`);
  } catch (e) {
    setState({ connected: false, error: String(e) });
    return;
  } finally {
    connecting = false;
  }
  ws = sock;

  ws.onopen = () => {
    retryDelay = RETRY_MIN;
    setState({ connected: true, error: null });
    // Un message toutes les 20 s maintient le service worker MV3 éveillé.
    clearInterval(keepAlive);
    keepAlive = setInterval(() => send({ type: 'ping' }), 20000);
    flushOutbox(); // événements de visionnage gardés pendant la coupure
  };
  ws.onmessage = (e) => {
    let msg;
    try { msg = JSON.parse(e.data); } catch { return; }
    if (msg.type === 'info') setState({ pin: msg.pin, urls: msg.urls, remotes: msg.remotes });
    else if (msg.type === 'remotes') {
      // Un téléphone de plus : il reçoit tout de suite les réglages Smart Skip
      if (msg.count > state.remotes) {
        sendSkipPrefs();
        sendTrackPref();
      }
      setState({ remotes: msg.count });
    }
    else if (msg.type === 'cmd') handleCommand(msg).catch((err) => send({ type: 'error', code: 'internal', detail: err.message }));
  };
  ws.onclose = (e) => {
    if (ws !== sock) return; // ancienne socket remplacée
    clearInterval(keepAlive);
    setState({
      connected: false,
      remotes: 0,
      // 1006 = connexion refusée ou coupée : le serveur n'est pas lancé
      error: e.reason || (e.code === 1006 ? 'serveur non lancé' : 'serveur injoignable'),
    });
    ws = null;
    setTimeout(connect, retryDelay);
    retryDelay = Math.min(retryDelay * 2, RETRY_MAX);
  };
  ws.onerror = () => {};
}

function send(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
  Cloud.broadcast(obj); // mode compte : mêmes messages sur le canal de l'appareil
}

function setState(patch) {
  const before = totalRemotes();
  state = { ...state, ...patch };
  // Les onglets ne relèvent leur état que si un téléphone est connecté
  if (totalRemotes() !== before) broadcastRemotes();
  chrome.action.setBadgeText({ text: state.connected ? (totalRemotes() ? '●' : '') : '!' });
  chrome.action.setBadgeBackgroundColor({ color: state.connected ? '#2ecc71' : '#e74c3c' });
  chrome.runtime.sendMessage({ type: 'state', state }).catch(() => {});
}

async function broadcastRemotes() {
  for (const tab of await chrome.tabs.query({ url: URL_PATTERNS })) {
    chrome.tabs.sendMessage(tab.id, { type: 'remotes', count: totalRemotes() }).catch(() => {});
  }
}

// ---------- Choix de l'onglet cible ----------
async function findTargetTab() {
  const tabs = await chrome.tabs.query({ url: URL_PATTERNS });
  if (!tabs.length) return null;
  const [focusedWin] = await chrome.windows.getAll({ windowTypes: ['normal'] }).then((ws) => ws.filter((w) => w.focused));
  return (
    tabs.find((t) => t.active && focusedWin && t.windowId === focusedWin.id) ||
    tabs.find((t) => t.active) ||
    tabs.find((t) => t.audible) ||
    tabs.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0]
  );
}

async function refreshTarget() {
  const tab = await findTargetTab();
  targetTabId = tab ? tab.id : null;
  return tab;
}

// ---------- Commandes ----------
// ---------- Smart Skip : préférences (chrome.storage fait foi, lu aussi par les onglets) ----------
async function getSkipPrefs() {
  const { smartSkip } = await chrome.storage.local.get('smartSkip');
  return sanitizeSkipPrefs(smartSkip);
}
async function sendSkipPrefs() {
  send({ type: 'skipPrefs', prefs: await getSkipPrefs(), support: skipSupport() });
}
// Toute modification (téléphone ou autre) est rediffusée aux téléphones
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.smartSkip) sendSkipPrefs();
});

// ---------- Recherche universelle : commande « watch » ----------
// Onglet → titre demandé, gardé jusqu'à un état final. Sert à attribuer la confirmation
// de lecture envoyée par un lecteur en iframe (Crunchyroll), qui ignore la recherche en cours.
const watchTabs = new Map();
const WATCH_END = ['playing', 'purchase_required', 'login_required', 'subscription_required'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Attend la fin du chargement de l'onglet (15 s maximum, puis on tente quand même)
function waitTabComplete(tabId, timeout = 15000) {
  return new Promise((resolve) => {
    let timer = null;
    const done = () => {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      resolve();
    };
    const onUpdated = (id, info) => {
      if (id === tabId && info.status === 'complete') done();
    };
    chrome.tabs.onUpdated.addListener(onUpdated);
    timer = setTimeout(done, timeout);
    // Chargement peut-être déjà terminé avant la mise en place de l'écoute
    chrome.tabs.get(tabId).then((t) => {
      if (t.status === 'complete' && !t.pendingUrl) done();
    }).catch(done);
  });
}

// Ouvre la plateforme puis y lance la recherche contextuelle, avec choix automatique du titre.
// Jamais d'achat : la page décide seule de lancer la lecture selon « kind » (content.js).
async function watchTitle(msg) {
  const service = String(msg.service || '');
  const title = String(msg.title || '').trim().slice(0, 200);
  if (!SITES[service] || !title) {
    send({ type: 'error', code: 'watch_missing' });
    return;
  }
  await openService(service);
  const tabId = targetTabId;
  if (tabId === null) return;
  watchTabs.set(tabId, { service, title });
  send({ type: 'watchStatus', state: 'opening', service, title });

  await waitTabComplete(tabId);
  const payload = {
    type: 'remote',
    cmd: 'search',
    q: title,
    autoPick: { title, year: Number(msg.year) || null, kind: String(msg.kind || '') },
  };
  // Le content script peut arriver juste après « complete » : un second essai, puis injection
  for (let i = 0; i < 2; i++) {
    try {
      await chrome.tabs.sendMessage(tabId, payload);
      return;
    } catch {
      await sleep(1000);
    }
  }
  try {
    const tab = await chrome.tabs.get(tabId);
    await injectInto(tab);
    await chrome.tabs.sendMessage(tabId, payload);
  } catch (err) {
    send({ type: 'error', code: 'watch_failed', detail: err.message });
  }
}

async function handleCommand(msg) {
  if (msg.cmd === 'getSkipPrefs') return sendSkipPrefs();
  if (msg.cmd === 'setSkipPrefs') return chrome.storage.local.set({ smartSkip: sanitizeSkipPrefs(msg.prefs) });
  if (msg.cmd === 'open') return openService(msg.service);
  if (msg.cmd === 'watch') return watchTitle(msg);
  if (msg.cmd === 'resume') return resumeContent(msg);
  if (msg.cmd === 'getTrackPref') return sendTrackPref();
  if (msg.cmd === 'setTrackPref') return chrome.storage.local.set({ trackHistory: msg.enabled !== false });

  const tab = await refreshTarget();
  if (!tab) {
    send({ type: 'error', code: 'no_stream_tab' });
    return;
  }

  // S'assurer que l'onglet est au premier plan (lecture, focus clavier…)
  if (!tab.active) await chrome.tabs.update(tab.id, { active: true });

  // `type` en dernier : le message du téléphone a type 'cmd', qui écrasait 'remote'
  const payload = { ...msg, type: 'remote' };
  try {
    await chrome.tabs.sendMessage(tab.id, payload);
  } catch {
    // Content script absent (onglet ouvert avant l'installation ou la mise à jour) → on l'injecte
    try {
      await injectInto(tab);
      await chrome.tabs.sendMessage(tab.id, payload);
    } catch (err) {
      send({ type: 'error', code: 'tab_unreachable', detail: err.message });
    }
  }
}

async function injectInto(tab) {
  await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['services.js', 'adapters.js', 'lib/tracker-rules.js', 'lib/match-rules.js', 'tracker.js', 'content.js'] });
  if (/netflix\.com/.test(tab.url || '')) {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['netflix-main.js'], world: 'MAIN' });
  }
}

// Après installation / mise à jour, les onglets déjà ouverts n'ont pas le script : on l'injecte.
async function injectAll() {
  for (const tab of await chrome.tabs.query({ url: URL_PATTERNS })) {
    injectInto(tab).catch(() => {});
  }
}

async function openService(service) {
  const url = SITES[service];
  if (!url) return;
  const tab = await findTargetTab();
  if (tab) {
    targetTabId = tab.id;
    await chrome.tabs.update(tab.id, { url, active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  } else {
    const t = await chrome.tabs.create({ url, active: true });
    targetTabId = t.id;
    await chrome.windows.update(t.windowId, { focused: true });
  }
}

// Vrai clic ou vraie touche dans un onglet, par le protocole de débogage de Chrome.
// Sert au plein écran : Chrome refuse requestFullscreen() après un clic simulé.
// On reste attaché tant que la vidéo est en plein écran : se détacher retire la barre
// « débogage » de Chrome, et ce changement d'interface fait sortir du plein écran.
// La page demande le détachement (releaseDebugger) quand le plein écran se termine.
const debuggerTabs = new Set();

async function withDebugger(tabId, run) {
  const target = { tabId };
  if (!debuggerTabs.has(tabId)) {
    try {
      await chrome.debugger.attach(target, '1.3');
    } catch {
      // Peut-être encore attaché par nous (script de fond redémarré entre-temps) : on réessaie
      await chrome.debugger.detach(target).catch(() => {});
      try {
        await chrome.debugger.attach(target, '1.3');
      } catch {
        // Ex. : outils de développement ouverts sur cet onglet
        return { error: 'fullscreen_devtools' };
      }
    }
    debuggerTabs.add(tabId);
  }
  try {
    await run((method, params) => chrome.debugger.sendCommand(target, method, params));
    return { ok: true };
  } catch (e) {
    releaseDebugger(tabId);
    return { error: 'fullscreen_failed', detail: e.message };
  }
}

// Toujours tenté : après un redémarrage du script de fond, debuggerTabs est vide alors
// que l'onglet peut encore être attaché
function releaseDebugger(tabId) {
  debuggerTabs.delete(tabId);
  chrome.debugger.detach({ tabId }).catch(() => {});
}

// Détaché par Chrome (barre fermée par l'utilisateur, onglet fermé…) : on oublie l'onglet
chrome.debugger.onDetach.addListener((source) => debuggerTabs.delete(source.tabId));

const trustedClick = (tabId, x, y) => withDebugger(tabId, async (cmd) => {
  await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
});

const trustedKey = (tabId, key) => withDebugger(tabId, async (cmd) => {
  const code = `Key${key.toUpperCase()}`;
  await cmd('Input.dispatchKeyEvent', { type: 'keyDown', key, code, text: key, windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0) });
  await cmd('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0) });
});

// ---------- Messages des content scripts et du popup ----------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'debug' || msg.type === 'error' || msg.type === 'results' || msg.type === 'skipEvent' || msg.type === 'tracks') {
    send(msg);
  } else if (msg.type === 'watchStatus' && sender.tab) {
    const w = watchTabs.get(sender.tab.id);
    // Lecteur en iframe : sa lecture ne compte que pour une recherche universelle en cours
    if (sender.frameId !== 0 && (!w || msg.state !== 'playing')) return;
    if (WATCH_END.includes(msg.state)) watchTabs.delete(sender.tab.id);
    if (msg.state === 'playing' && resumeTabs.has(sender.tab.id)) afterResumePlaying(sender.tab.id);
    send({ type: 'watchStatus', state: msg.state, service: msg.service || w?.service, title: msg.title || w?.title || '' });
  } else if (msg.type === 'status' && sender.tab) {
    if (targetTabId === null) refreshTarget();
    if (sender.tab.id !== targetTabId) return;
    // Lecteur dans une iframe : on ignore la page parente sans vidéo du même onglet
    if (msg.hasVideo) lastVideoAt[sender.tab.id] = Date.now();
    else if (Date.now() - (lastVideoAt[sender.tab.id] || 0) < 3000) return;
    send(msg);
  } else if ((msg.type === 'trustedClick' || msg.type === 'trustedKey') && sender.tab && sender.frameId === 0) {
    // Seulement le cadre principal d'un onglet de streaming (là où tourne notre script de page)
    const run = msg.type === 'trustedClick'
      ? trustedClick(sender.tab.id, Number(msg.x), Number(msg.y))
      : trustedKey(sender.tab.id, String(msg.key).slice(0, 1));
    run.then(sendResponse);
    return true; // réponse asynchrone
  } else if (msg.type === 'releaseDebugger' && sender.tab) {
    releaseDebugger(sender.tab.id);
  } else if (msg.type === 'track' && sender.tab && sender.frameId === 0 && msg.event) {
    trackEvent(msg.event);
  } else if (msg.type === 'trackFrame' && sender.tab && sender.frameId !== 0) {
    // Position du lecteur en iframe, transmise à la page principale du même onglet
    chrome.tabs.sendMessage(sender.tab.id, { type: 'trackFrame', sample: msg.sample }, { frameId: 0 }).catch(() => {});
  } else if (msg.type === 'cloudState' && !sender.tab) {
    // Popup : association au compte (code d'appairage ou appareil associé)
    Cloud.state().then(sendResponse);
    return true;
  } else if (msg.type === 'cloudUnpair' && !sender.tab) {
    Cloud.unpair().then(() => sendResponse({ ok: true }), (e) => sendResponse({ error: String(e.message || e) }));
    return true;
  } else if (msg.type === 'getRemotes') {
    sendResponse(totalRemotes());
  } else if (msg.type === 'getState') {
    connect();
    sendResponse(state);
  } else if (msg.type === 'setServer') {
    chrome.storage.local.set({ server: msg.server }).then(() => {
      if (ws) ws.close();
      else connect();
    });
  }
});

// ---------- Suivi de visionnage ----------
// Événements du tracker (tracker.js) : complétés par l'identifiant de cet ordinateur, puis
// envoyés au serveur. Serveur injoignable : gardés dans une file (chrome.storage, 500 au plus)
// vidée à la reconnexion. Opérations sur la file mises bout à bout pour ne rien perdre.
const OUTBOX_MAX = 500;
let trackChain = Promise.resolve();
const serial = (fn) => (trackChain = trackChain.then(fn).catch(() => {}));

async function deviceId() {
  const { deviceId: id } = await chrome.storage.local.get('deviceId');
  if (id) return id;
  const fresh = crypto.randomUUID();
  await chrome.storage.local.set({ deviceId: fresh });
  return fresh;
}

function trackEvent(event) {
  serial(async () => {
    const { trackHistory, trackOutbox = [] } = await chrome.storage.local.get(['trackHistory', 'trackOutbox']);
    if (trackHistory === false) return; // historique désactivé : rien ne part
    trackOutbox.push({ ...event, deviceId: await deviceId() });
    await chrome.storage.local.set({ trackOutbox: trackOutbox.slice(-OUTBOX_MAX) });
  });
  flushOutbox();
}

// Extension associée à un compte : l'historique va dans le compte (fusion côté base, sans
// doublon) ; sinon au serveur local. En cas d'échec, la file est gardée pour le prochain essai.
function flushOutbox() {
  serial(async () => {
    const { trackOutbox = [] } = await chrome.storage.local.get('trackOutbox');
    if (!trackOutbox.length) return;
    if (await Cloud.paired()) {
      await Cloud.recordEvents(trackOutbox);
    } else {
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      for (const event of trackOutbox) ws.send(JSON.stringify({ type: 'track', event }));
    }
    await chrome.storage.local.remove('trackOutbox');
  });
}

// Réglage « Enregistrer l'historique » : envoyé aux téléphones à chaque changement.
// Désactivé : la file en attente est vidée aussi.
async function sendTrackPref() {
  const { trackHistory } = await chrome.storage.local.get('trackHistory');
  send({ type: 'trackPref', enabled: trackHistory !== false });
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.trackHistory) return;
  if (changes.trackHistory.newValue === false) serial(() => chrome.storage.local.remove('trackOutbox'));
  sendTrackPref();
});

// ---------- Reprise (Fast Start) ----------
// Lien fourni par la bibliothèque du serveur, revérifié ici : https et site de la plateforme.
// La plateforme reprend d'elle-même (Netflix, Disney+, Prime) ; sinon on se repositionne
// une fois la lecture confirmée, si elle est repartie du début.
const resumeTabs = new Map(); // onglet → position enregistrée
async function resumeContent(msg) {
  const platform = String(msg.platform || '');
  const link = String(msg.link || '');
  const title = String(msg.title || '').slice(0, 200);
  if (!SITES[platform] || !TrackerRules.linkAllowed(platform, link)) {
    send({ type: 'error', code: 'resume_invalid' });
    return;
  }
  const tab = await findTargetTab();
  let tabId;
  if (tab) {
    await chrome.tabs.update(tab.id, { url: link, active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
    tabId = tab.id;
  } else {
    const t = await chrome.tabs.create({ url: link, active: true });
    await chrome.windows.update(t.windowId, { focused: true });
    tabId = t.id;
  }
  targetTabId = tabId;
  const position = Number(msg.position) || 0;
  const duration = Number(msg.duration) || 0;
  // Position utile seulement entre 30 s et 95 % (au-delà, repartir du début ou de la suite est normal)
  if (position > 30 && (!duration || position < duration * 0.95)) resumeTabs.set(tabId, position);
  else resumeTabs.delete(tabId);
  watchTabs.set(tabId, { service: platform, title });
  send({ type: 'watchStatus', state: 'opening', service: platform, title });

  await waitTabComplete(tabId);
  const payload = { type: 'remote', cmd: 'resume', title };
  for (let i = 0; i < 2; i++) {
    try {
      await chrome.tabs.sendMessage(tabId, payload, { frameId: 0 });
      return;
    } catch {
      await sleep(1000);
    }
  }
  try {
    await injectInto(await chrome.tabs.get(tabId));
    await chrome.tabs.sendMessage(tabId, payload, { frameId: 0 });
  } catch (err) {
    send({ type: 'error', code: 'tab_unreachable', detail: err.message });
  }
}

// Lecture confirmée : repositionnement si la plateforme est repartie du début
async function afterResumePlaying(tabId) {
  const position = resumeTabs.get(tabId);
  resumeTabs.delete(tabId);
  if (!position) return;
  await sleep(2500); // le temps que la plateforme applique sa propre reprise
  chrome.tabs.sendMessage(tabId, { type: 'remote', cmd: 'resumeSeek', position }).catch(() => {});
}

// L'onglet cible suit l'onglet que l'utilisateur affiche ; on oublie les onglets fermés
chrome.tabs.onActivated.addListener(() => refreshTarget());
chrome.tabs.onRemoved.addListener((tabId) => {
  delete lastVideoAt[tabId];
  watchTabs.delete(tabId);
  if (tabId === targetTabId) refreshTarget();
});

// ---------- Démarrage / reconnexion ----------
chrome.runtime.onStartup.addListener(connect);
chrome.runtime.onInstalled.addListener(() => {
  connect();
  injectAll();
});
chrome.alarms.create('reconnect', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name !== 'reconnect') return;
  connect();
  Cloud.resume().catch(() => {});
  flushOutbox();
});
connect();

// ---------- Mode compte : commandes reçues par le canal de l'appareil ----------
// Même traitement que les commandes du relais local ; le bail a déjà été vérifié par Cloud.
Cloud.setHandlers({
  onCommand: (cmd) => handleCommand({ ...cmd, type: 'cmd' }).catch((err) => send({ type: 'error', code: 'internal', detail: err.message })),
  onControllers: (n) => {
    // Une télécommande de plus : elle reçoit tout de suite les réglages
    if (n > state.cloudRemotes) {
      sendSkipPrefs();
      sendTrackPref();
    }
    setState({ cloudRemotes: n });
  },
});
Cloud.resume().catch(() => {});
