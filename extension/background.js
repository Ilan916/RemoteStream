// Service worker de l'extension : garde une connexion WebSocket vers le serveur
// relais et route les commandes de la télécommande vers l'onglet de streaming.

const DEFAULT_SERVER = 'ws://localhost:8787/ws';

const SITES = {
  netflix: 'https://www.netflix.com/browse',
  prime: 'https://www.primevideo.com/',
  disney: 'https://www.disneyplus.com/home',
  crunchyroll: 'https://www.crunchyroll.com/',
};

const URL_PATTERNS = [
  '*://*.netflix.com/*',
  '*://*.primevideo.com/*',
  '*://*.amazon.fr/*video*',
  '*://*.amazon.com/*video*',
  '*://*.disneyplus.com/*',
  '*://*.crunchyroll.com/*',
];

let ws = null;
let state = { connected: false, remotes: 0, pin: null, urls: [], error: null };
let keepAlive = null;
// Serveur arrêté : Chrome note chaque connexion refusée dans « Erreurs ».
// On espace donc les tentatives (3 s → 30 s) au lieu de réessayer en boucle.
const RETRY_MIN = 3000;
const RETRY_MAX = 30000;
let retryDelay = RETRY_MIN;
let lastStatusTabId = null;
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
  };
  ws.onmessage = (e) => {
    let msg;
    try { msg = JSON.parse(e.data); } catch { return; }
    if (msg.type === 'info') setState({ pin: msg.pin, urls: msg.urls, remotes: msg.remotes });
    else if (msg.type === 'remotes') setState({ remotes: msg.count });
    else if (msg.type === 'cmd') handleCommand(msg).catch((err) => send({ type: 'error', message: err.message }));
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
}

function setState(patch) {
  state = { ...state, ...patch };
  chrome.action.setBadgeText({ text: state.connected ? (state.remotes ? '●' : '') : '!' });
  chrome.action.setBadgeBackgroundColor({ color: state.connected ? '#2ecc71' : '#e74c3c' });
  chrome.runtime.sendMessage({ type: 'state', state }).catch(() => {});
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

// ---------- Commandes ----------
async function handleCommand(msg) {
  if (msg.cmd === 'open') return openService(msg.service);

  const tab = await findTargetTab();
  if (!tab) {
    send({ type: 'error', message: 'Aucun onglet de streaming ouvert' });
    return;
  }

  if (msg.cmd === 'fullscreen') return toggleFullscreen(tab);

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
      send({ type: 'error', message: `Onglet ${tab.url} : ${err.message}` });
    }
  }
}

async function injectInto(tab) {
  await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['content.js'] });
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
    await chrome.tabs.update(tab.id, { url, active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  } else {
    const t = await chrome.tabs.create({ url, active: true });
    await chrome.windows.update(t.windowId, { focused: true });
  }
}

// Le plein écran HTML5 exige un geste utilisateur : on passe donc la fenêtre
// Chrome en plein écran (le lecteur occupe déjà toute la page).
async function toggleFullscreen(tab) {
  const win = await chrome.windows.get(tab.windowId);
  if (win.state === 'fullscreen') {
    const { prevState } = await chrome.storage.session.get('prevState');
    await chrome.windows.update(win.id, { state: prevState || 'normal' });
  } else {
    await chrome.storage.session.set({ prevState: win.state === 'minimized' ? 'normal' : win.state });
    await chrome.windows.update(win.id, { state: 'fullscreen', focused: true });
  }
}

// ---------- Messages des content scripts et du popup ----------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'debug' || msg.type === 'error') {
    send(msg);
  } else if (msg.type === 'status' && sender.tab) {
    // Priorité à l'onglet actif ; sinon on garde le dernier onglet qui joue une vidéo
    if (!sender.tab.active && !(msg.hasVideo && !msg.paused) && sender.tab.id !== lastStatusTabId) return;
    // Crunchyroll : la vidéo peut être dans une iframe, on ignore la page parente sans vidéo
    if (msg.hasVideo) lastVideoAt[sender.tab.id] = Date.now();
    else if (Date.now() - (lastVideoAt[sender.tab.id] || 0) < 3000) return;
    lastStatusTabId = sender.tab.id;
    send({ ...msg, tabId: sender.tab.id });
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

// ---------- Démarrage / reconnexion ----------
chrome.runtime.onStartup.addListener(connect);
chrome.runtime.onInstalled.addListener(() => {
  connect();
  injectAll();
});
chrome.alarms.create('reconnect', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((a) => a.name === 'reconnect' && connect());
connect();
